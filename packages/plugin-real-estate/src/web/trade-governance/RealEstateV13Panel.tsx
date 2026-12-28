import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button, InlineAlert, Input, Select, SurfaceCard } from "@saas-basics/ui";
import {
  approveReOrphanDeal,
  claimReOrphanDeal,
  createPublicReShare,
  createReCommissionDispute,
  getRePurchaseSituation,
  importReOrphanDeal,
  listReAutoRecommendations,
  listReCommissionDisputes,
  listReOrphanDeals,
  listRePersonalDeficits,
  resolveReCommissionDispute,
  triggerReAutoRecommend,
  triggerReTierRollbackDeficit,
  type ReCommissionLedgerRow,
  type ReOpportunitySummary,
  type ReOrderRow,
  type RePurchaseSituation,
  type ReUnitRow
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import { PublicShareIssuer } from "../../../../../shared/real-estate/public-share";
import { ReReminderInbox } from "../workbench/ReReminderInbox";
import { DataTableShell, SENTINEL_NONE, TD_CLS, TH_CLS, errMsg, localMonth, useCurrentAuth } from "./_shared";

export interface RealEstateV13PanelProps {
  mode?: "situation" | "match" | "orphan" | "dispute" | "notifications" | "all";
  selectedProjectId?: number;
  defaultOpportunityId?: number;
  opportunities: ReOpportunitySummary[];
  units: ReUnitRow[];
  orders: ReOrderRow[];
  ledgers: ReCommissionLedgerRow[];
}

export function RealEstateV13Panel({
  mode = "all",
  selectedProjectId,
  defaultOpportunityId,
  opportunities,
  units,
  orders,
  ledgers
}: RealEstateV13PanelProps) {
  const [activeOppId, setActiveOppId] = useState<number | undefined>(defaultOpportunityId);
  const [situation, setSituation] = useState<RePurchaseSituation | null>(null);
  const [recommendations, setRecommendations] = useState<Array<Record<string, unknown>>>([]);
  const [orphanDeals, setOrphanDeals] = useState<Array<Record<string, unknown>>>([]);
  const [disputes, setDisputes] = useState<Array<Record<string, unknown>>>([]);
  const [deficits, setDeficits] = useState<Array<Record<string, unknown>>>([]);
  const [loadError, setLoadError] = useState("");
  const [generatedShareUrl, setGeneratedShareUrl] = useState("");
  const [selectedShareUnitIds, setSelectedShareUnitIds] = useState<number[]>([]);
  const [issuer] = useState(() => new PublicShareIssuer());
  const [sharing, setSharing] = useState(false);
  const { user, hasPermission } = useCurrentAuth();
  const canShare = hasPermission("biz_real_estate:query")
    && (hasPermission("biz_real_estate:trade") || hasPermission("biz_real_estate:share"));
  const scope = JSON.stringify([user?.tenantId, user?.userId, user?.subjectBindingPublicId, selectedProjectId]);

  const [recipientPhoneLast4, setRecipientPhoneLast4] = useState("");
  const [orphanForm, setOrphanForm] = useState({
    externalDealRef: "",
    buyerMaskedName: "",
    unitLabel: "",
    dealAmount: "",
    claimEvidence: "客户签收凭证与带看记录"
  });
  const [disputeForm, setDisputeForm] = useState({
    ledgerId: undefined as number | undefined,
    reasonCode: "SPLIT_RATIO_ERROR",
    detailText: ""
  });
  const [resolveForm, setResolveForm] = useState({
    disputeId: undefined as number | undefined,
    upheld: true,
    financeReply: "",
    adjustmentDelta: 0
  });
  const [deficitForm, setDeficitForm] = useState({
    orderId: undefined as number | undefined,
    beneficiaryUserId: "",
    settlementMonth: localMonth()
  });

  useEffect(() => {
    if (defaultOpportunityId) setActiveOppId(defaultOpportunityId);
  }, [defaultOpportunityId]);

  const oppId = activeOppId || defaultOpportunityId;
  const chosen = selectedShareUnitIds.map(id => units.find(unit => unit.id === id));
  const selectedStock = JSON.stringify(chosen.map(u => u && [u.id, u.version, u.totalPrice, u.unitStatus, u.externalConflictFlag]));
  useEffect(() => {
    setSelectedShareUnitIds([]);
    setRecipientPhoneLast4("");
  }, [scope, canShare, mode, oppId]);
  useEffect(() => {
    setGeneratedShareUrl("");
    return () => issuer.reset();
  }, [issuer, scope, canShare, mode, oppId, selectedStock, recipientPhoneLast4]);

  const loadAll = useCallback(async () => {
    setLoadError("");
    try {
      const show = (m: string) => mode === "all" || mode === m;
      const [orphans, disp, def, sit, recs] = await Promise.all([
        show("orphan") ? listReOrphanDeals(selectedProjectId) : Promise.resolve([]),
        show("dispute") ? listReCommissionDisputes() : Promise.resolve([]),
        show("dispute") ? listRePersonalDeficits() : Promise.resolve([]),
        oppId && show("situation") ? getRePurchaseSituation(oppId) : Promise.resolve(null),
        oppId && show("match") ? listReAutoRecommendations(oppId) : Promise.resolve([])
      ]);
      setOrphanDeals(orphans as unknown as Array<Record<string, unknown>>);
      setDisputes(disp as unknown as Array<Record<string, unknown>>);
      setDeficits(def as unknown as Array<Record<string, unknown>>);
      setSituation(sit);
      setRecommendations(recs as unknown as Array<Record<string, unknown>>);
    } catch (e) {
      setLoadError(errMsg(e, "读取失败，请点击重试"));
    }
  }, [mode, selectedProjectId, oppId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAutoRecommend = async () => {
    if (!oppId) {
      toast.warning("请先选择客户购房档案");
      return;
    }
    try {
      setSelectedShareUnitIds([]);
      await triggerReAutoRecommend(oppId, "MANUAL_RECALC");
      toast.success("已按最新家庭预算、成员诉求及在售库存重算推荐");
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "重算失败"));
    }
  };

  const handleCreateGuestShare = async () => {
    if (!canShare || sharing || issuer.busy) return;
    setGeneratedShareUrl("");
    if (!oppId) return toast.warning("请先选择客户购房档案");
    if (!selectedShareUnitIds.length) return toast.warning("请勾选实际要发送给客户看的房源");
    if (chosen.some(u => !u || u.unitStatus !== "AVAILABLE" || u.externalConflictFlag))
      return toast.warning("已选房源有变动，请重新核对");
    if (!/^\d{4}$/.test(recipientPhoneLast4.trim())) {
      return toast.warning("请填写受邀客户手机号后 4 位数字，用于打开页面核验");
    }
    setSharing(true);
    try {
      const share = await issuer.submit(scope, {
        opportunityId: oppId,
        unitIds: [...selectedShareUnitIds],
        recipientPhoneLast4: recipientPhoneLast4.trim()
      }, createPublicReShare);
      if (!share) return;
      setGeneratedShareUrl(`/public/re-share/${encodeURIComponent(share.shareToken)}`);
      toast.success(`已生成外客选房短链（共 ${selectedShareUnitIds.length} 套）`);
    } catch (e) {
      toast.error(errMsg(e, "生成分享失败"));
    } finally {
      setSharing(false);
    }
  };

  const handleImportOrphan = async () => {
    if (!selectedProjectId) return toast.warning("请先选择在售项目");
    const amt = Number(orphanForm.dealAmount);
    if (!orphanForm.externalDealRef.trim() || !orphanForm.unitLabel.trim() || !(amt > 0)) {
      return toast.warning("请填写外部单号、房号与成交金额");
    }
    try {
      await importReOrphanDeal({
        projectId: selectedProjectId,
        externalDealRef: orphanForm.externalDealRef.trim(),
        buyerMaskedName: orphanForm.buyerMaskedName.trim() || undefined,
        unitLabel: orphanForm.unitLabel.trim(),
        dealAmount: amt
      });
      toast.success("外部无主成交已录入暂存池，等待认领");
      setOrphanForm((p) => ({ ...p, externalDealRef: "", unitLabel: "" }));
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "导入失败"));
    }
  };

  const handleClaimOrphan = async (dealId: number) => {
    if (!oppId) return toast.warning("请先在上方选择要归属的客户档案");
    try {
      await claimReOrphanDeal(dealId, oppId, orphanForm.claimEvidence.trim() || "带看及客户凭证");
      toast.success("认领申请已提交，待主管或案场审核");
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "认领失败"));
    }
  };

  const handleApproveOrphan = async (dealId: number, approved: boolean) => {
    try {
      await approveReOrphanDeal(dealId, approved);
      toast.success(approved ? "无主成交认领已审核通过" : "无主成交认领已驳回");
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "审核失败"));
    }
  };

  const handleCreateDispute = async () => {
    if (!disputeForm.ledgerId) return toast.warning("请先选择具体一笔佣金明细");
    if (!disputeForm.detailText.trim()) return toast.warning("请填写异议说明与核对依据");
    try {
      await createReCommissionDispute({
        ledgerId: disputeForm.ledgerId,
        reasonCode: disputeForm.reasonCode,
        detailText: disputeForm.detailText.trim()
      });
      toast.success("佣金异议已提交，进入财务复核待办");
      setDisputeForm((p) => ({ ...p, detailText: "" }));
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "提交异议失败"));
    }
  };

  const handleResolveDispute = async () => {
    if (!resolveForm.disputeId || !resolveForm.financeReply.trim()) {
      return toast.warning("请选择待复核异议单并填写财务复核说明");
    }
    try {
      await resolveReCommissionDispute(resolveForm.disputeId, {
        upheld: resolveForm.upheld,
        financeReply: resolveForm.financeReply.trim(),
        adjustmentDelta: resolveForm.upheld ? resolveForm.adjustmentDelta : 0
      });
      toast.success("财务复核已确认处理");
      setResolveForm((p) => ({ ...p, disputeId: undefined, financeReply: "" }));
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "复核失败（申请人本人不可自审）"));
    }
  };

  const handleTierRollback = async () => {
    const uid = Number(deficitForm.beneficiaryUserId);
    if (!selectedProjectId || !deficitForm.orderId || !(uid > 0)) {
      return toast.warning("请选择项目、退房成交单与关联顾问");
    }
    try {
      await triggerReTierRollbackDeficit({
        projectId: selectedProjectId,
        cancelledOrderId: deficitForm.orderId,
        beneficiaryUserId: uid,
        settlementMonth: deficitForm.settlementMonth
      });
      toast.warning("已完成跳档退佣回算（已发原凭证保持不变）");
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "回算失败"));
    }
  };

  const openDisputes = disputes.filter((d) => d.disputeStatus === "OPEN");

  return (
    <div className="mt-2 space-y-3">
      {mode !== "notifications" && (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-60"
            size="sm"
            value={oppId ? String(oppId) : SENTINEL_NONE}
            onValueChange={(v) => setActiveOppId(v === SENTINEL_NONE ? undefined : Number(v))}
            options={[
              { value: SENTINEL_NONE, label: "选择客户购房档案" },
              ...opportunities.map((o) => ({ value: String(o.id), label: `${o.opportunityCode} · ${o.title}` }))
            ]}
          />
          <Button variant="outline" size="xs" onClick={() => void loadAll()}>
            刷新
          </Button>
        </div>
      )}

      {loadError && (
        <InlineAlert tone="danger" title={loadError}>
          <Button variant="link" size="xs" onClick={() => void loadAll()}>
            重新加载
          </Button>
        </InlineAlert>
      )}

      {(mode === "all" || mode === "situation") && (
        <SurfaceCard className="space-y-2 p-4">
          <strong className="block text-sm font-semibold text-fg">家庭购房诉求</strong>
          {situation ? (
            situation.summaryRestricted ? (
              <InlineAlert tone="warning" title="仅摘要：已隐藏详细家庭成员与客户原话" />
            ) : (
              <>
                <p className="text-[13px] text-fg-secondary">
                  共同目标：{situation.jointGoals.join("；") || "待补充"} ｜ 待核实：
                  {situation.blockers.join("；") || "无"}
                </p>
                <ul className="list-disc space-y-1 pl-5 text-xs text-fg-secondary">
                  {situation.memberRequirements.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                  {situation.recordingEvidence.map((item) => (
                    <li key={`${item.recordingId}-${item.startSec}-${item.endSec}`}>
                      {item.speaker} · {item.unitLabel || "本次带看"} · {item.value || item.quote}{" "}
                      <Link
                        className="text-brand hover:underline"
                        to={`/apps/real_estate/visits/recordings/${situation.opportunityId}?visitId=${item.visitId}&recordingId=${item.recordingId}&second=${item.startSec}`}
                      >
                        回听 {item.startSec}–{item.endSec} 秒
                      </Link>
                    </li>
                  ))}
                </ul>
                {situation.statementConflicts.length > 0 && (
                  <DataTableShell>
                    <thead>
                      <tr>
                        <th className={TH_CLS}>冲突主题</th>
                        <th className={TH_CLS}>此前说法</th>
                        <th className={TH_CLS}>最新说法</th>
                      </tr>
                    </thead>
                    <tbody>
                      {situation.statementConflicts.map((c, idx) => (
                        <tr key={idx}>
                          <td className={TD_CLS}>{c.topic}</td>
                          <td className={TD_CLS}>{c.priorStatement}</td>
                          <td className={TD_CLS}>{c.latestStatement}</td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTableShell>
                )}
              </>
            )
          ) : (
            <div className="py-4 text-center text-xs text-fg-muted">选择客户后查看家庭共同目标与待核对的分歧</div>
          )}
        </SurfaceCard>
      )}

      {(mode === "all" || mode === "match") && (
        <SurfaceCard className="space-y-3 p-4">
          <strong className="block text-sm font-semibold text-fg">{canShare ? "选中房源分享给客户（仅发勾选房源）" : "按家庭需求推荐房源"}</strong>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="soft" size="xs" onClick={() => void handleAutoRecommend()}>
              按家庭需求重算 Top-3
            </Button>
            {canShare && <Input
              className="w-48"
              maxLength={4}
              value={recipientPhoneLast4}
              onChange={(e) => setRecipientPhoneLast4(e.target.value)}
              placeholder="受邀人手机后4位（必填）"
            />}
            {canShare && <Button variant="primary" size="xs" disabled={sharing} onClick={() => void handleCreateGuestShare()}>
              {generatedShareUrl ? "重新生成外客选房分享链接" : "生成外客选房分享链接"}
            </Button>}
            {canShare && generatedShareUrl && (
              <a href={generatedShareUrl} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline">
                预览当前外客链接 ({generatedShareUrl})
              </a>
            )}
          </div>
          {canShare && <div className="flex flex-wrap gap-3 text-xs">
            {units.map((u) => {
              const checked = selectedShareUnitIds.includes(u.id);
              return (
                <label key={u.id} className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && (u.unitStatus !== "AVAILABLE" || u.externalConflictFlag)}
                    onChange={() =>
                      setSelectedShareUnitIds((prev) =>
                        checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                      )
                    }
                  />
                  <span>
                    {u.unitLabel} · {formatExactMoney(u.totalPrice)} ({u.unitStatus})
                  </span>
                </label>
              );
            })}
          </div>}
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>触发来源</th>
                <th className={TH_CLS}>状态</th>
                <th className={TH_CLS}>失效原因</th>
                <th className={TH_CLS}>推荐房数 / 待补充问题</th>
              </tr>
            </thead>
            <tbody>
              {recommendations.map((row, idx) => {
                const tops = Array.isArray(row.topRecommendations) ? row.topRecommendations : [];
                const qs = Array.isArray(row.followUpQuestions) ? (row.followUpQuestions as string[]) : [];
                return (
                  <tr key={idx}>
                    <td className={TD_CLS}>{String(row.triggerSource || "-")}</td>
                    <td className={TD_CLS}>{String(row.status || "-")}</td>
                    <td className={TD_CLS}>{String(row.invalidReason || "-")}</td>
                    <td className={TD_CLS}>
                      Top{tops.length} · {qs.join("；") || "需求信息齐全"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      )}

      {(mode === "all" || mode === "notifications") && <ReReminderInbox />}

      {(mode === "all" || mode === "orphan") && (
        <SurfaceCard className="space-y-3 p-4">
          <strong className="block text-sm font-semibold text-fg">案场无主成交认领池</strong>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="w-36"
              value={orphanForm.externalDealRef}
              onChange={(e) => setOrphanForm((p) => ({ ...p, externalDealRef: e.target.value }))}
              placeholder="外部成交单号"
            />
            <Input
              className="w-32"
              value={orphanForm.buyerMaskedName}
              onChange={(e) => setOrphanForm((p) => ({ ...p, buyerMaskedName: e.target.value }))}
              placeholder="买方脱敏称呼"
            />
            <Input
              className="w-28"
              value={orphanForm.unitLabel}
              onChange={(e) => setOrphanForm((p) => ({ ...p, unitLabel: e.target.value }))}
              placeholder="房号"
            />
            <Input
              className="w-36"
              type="number"
              value={orphanForm.dealAmount}
              onChange={(e) => setOrphanForm((p) => ({ ...p, dealAmount: e.target.value }))}
              placeholder="成交金额(元)"
            />
            <Button variant="primary" size="xs" onClick={() => void handleImportOrphan()}>
              登记无主成交
            </Button>
          </div>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>外部单号</th>
                <th className={TH_CLS}>房号</th>
                <th className={TH_CLS}>成交金额（元）</th>
                <th className={TH_CLS}>状态</th>
                <th className={TH_CLS}>操作</th>
              </tr>
            </thead>
            <tbody>
              {orphanDeals.map((row) => {
                const id = Number(row.id);
                const st = String(row.claimStatus || "");
                return (
                  <tr key={id}>
                    <td className={TD_CLS}>{String(row.externalDealRef || "-")}</td>
                    <td className={TD_CLS}>{String(row.unitLabel || "-")}</td>
                    <td className={`${TD_CLS} tabular-nums`}>{formatExactMoney(Number(row.dealAmount || 0))}</td>
                    <td className={TD_CLS}>{st}</td>
                    <td className={TD_CLS}>
                      {st === "UNCLAIMED" ? (
                        <Button variant="link" size="xs" onClick={() => void handleClaimOrphan(id)}>
                          认领到选中客户
                        </Button>
                      ) : st === "CLAIM_PENDING" ? (
                        <div className="flex gap-2">
                          <Button variant="link" size="xs" onClick={() => void handleApproveOrphan(id, true)}>
                            审核通过
                          </Button>
                          <Button variant="dangerOutline" size="xs" onClick={() => void handleApproveOrphan(id, false)}>
                            驳回
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      )}

      {(mode === "all" || mode === "dispute") && (
        <SurfaceCard className="space-y-3 p-4">
          <strong className="block text-sm font-semibold text-fg">佣金异议提交、财务独立复核与退佣欠款台账</strong>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              className="w-60"
              size="sm"
              value={disputeForm.ledgerId ? String(disputeForm.ledgerId) : SENTINEL_NONE}
              onValueChange={(v) =>
                setDisputeForm((p) => ({ ...p, ledgerId: v === SENTINEL_NONE ? undefined : Number(v) }))
              }
              options={[
                { value: SENTINEL_NONE, label: "选择有疑问的佣金明细" },
                ...ledgers.map((l) => ({
                  value: String(l.id),
                  label: `#${l.id} ${l.contributionRole} ${formatExactMoney(l.commissionAmount)}`
                }))
              ]}
            />
            <Input
              className="min-w-[200px] flex-1"
              value={disputeForm.detailText}
              onChange={(e) => setDisputeForm((p) => ({ ...p, detailText: e.target.value }))}
              placeholder="填写具体异议依据与差额说明"
            />
            <Button variant="outline" size="xs" onClick={() => void handleCreateDispute()}>
              对选定明细提出异议
            </Button>
          </div>

          {openDisputes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                className="w-56"
                size="sm"
                value={resolveForm.disputeId ? String(resolveForm.disputeId) : SENTINEL_NONE}
                onValueChange={(v) =>
                  setResolveForm((p) => ({ ...p, disputeId: v === SENTINEL_NONE ? undefined : Number(v) }))
                }
                options={[
                  { value: SENTINEL_NONE, label: "财务复核：选择待处理异议单" },
                  ...openDisputes.map((d) => ({
                    value: String(d.id),
                    label: `#${String(d.id)} 申请人:${String(d.appellantUserId)} · ${String(d.reasonCode)}`
                  }))
                ]}
              />
              <Input
                className="w-32"
                type="number"
                value={String(resolveForm.adjustmentDelta)}
                onChange={(e) => setResolveForm((p) => ({ ...p, adjustmentDelta: Number(e.target.value) || 0 }))}
                placeholder="调账差额(元)"
              />
              <Input
                className="min-w-[180px] flex-1"
                value={resolveForm.financeReply}
                onChange={(e) => setResolveForm((p) => ({ ...p, financeReply: e.target.value }))}
                placeholder="财务复核说明（申请人不可自审）"
              />
              <Button variant="primary" size="xs" onClick={() => void handleResolveDispute()}>
                财务确认调账
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Select
              className="w-52"
              size="sm"
              value={deficitForm.orderId ? String(deficitForm.orderId) : SENTINEL_NONE}
              onValueChange={(v) =>
                setDeficitForm((p) => ({ ...p, orderId: v === SENTINEL_NONE ? undefined : Number(v) }))
              }
              options={[
                { value: SENTINEL_NONE, label: "阶梯跳档：选择退房订单" },
                ...orders.map((o) => ({ value: String(o.id), label: o.orderNo }))
              ]}
            />
            <Input
              className="w-32"
              type="number"
              value={deficitForm.beneficiaryUserId}
              onChange={(e) => setDeficitForm((p) => ({ ...p, beneficiaryUserId: e.target.value }))}
              placeholder="涉事顾问ID"
            />
            <Button variant="dangerOutline" size="xs" onClick={() => void handleTierRollback()}>
              重算个人退佣欠款台账
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <DataTableShell>
              <thead>
                <tr>
                  <th className={TH_CLS}>单号</th>
                  <th className={TH_CLS}>申请人</th>
                  <th className={TH_CLS}>异议说明</th>
                  <th className={TH_CLS}>处理状态</th>
                </tr>
              </thead>
              <tbody>
                {disputes.map((d) => (
                  <tr key={String(d.id)}>
                    <td className={TD_CLS}>{String(d.id)}</td>
                    <td className={TD_CLS}>{String(d.appellantUserId)}</td>
                    <td className={TD_CLS}>{String(d.detailText || "-")}</td>
                    <td className={TD_CLS}>{String(d.disputeStatus || "-")}</td>
                  </tr>
                ))}
              </tbody>
            </DataTableShell>

            <DataTableShell>
              <thead>
                <tr>
                  <th className={TH_CLS}>顾问ID</th>
                  <th className={TH_CLS}>待抵扣欠款（元）</th>
                  <th className={TH_CLS}>状态</th>
                </tr>
              </thead>
              <tbody>
                {deficits.map((d, i) => (
                  <tr key={i}>
                    <td className={TD_CLS}>{String(d.beneficiaryUserId)}</td>
                    <td className={`${TD_CLS} tabular-nums`}>{formatExactMoney(Number(d.deficitAmount || 0))}</td>
                    <td className={TD_CLS}>{String(d.status || "-")}</td>
                  </tr>
                ))}
              </tbody>
            </DataTableShell>
          </div>
        </SurfaceCard>
      )}
    </div>
  );
}
