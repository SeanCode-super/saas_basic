import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import {
  createReAfterSalesTicket,
  listReAfterSalesTickets,
  listReAlerts,
  listReOrders,
  reassignReDepartedTickets,
  updateReAfterSalesTicket,
  updateReMortgageStage,
  workPageRows,
  type ReAfterSalesTicketRow,
  type ReAlertItem,
  type ReOrderRow,
  type WorkplaceRow
} from "../../api";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_NONE,
  SectionCardHeader,
  TD_CLS,
  TH_CLS,
  errMsg,
  useClientPagination,
  useCurrentAuth,
  useReWorkPage,
  useTradeGovernanceStore
} from "./_shared";

const TICKET_KINDS: Record<string, string> = {
  handover: "CONTRACT_HANDOVER",
  mortgages: "DEED_TRANSFER",
  delivery: "HANDOVER",
  tickets: "COMPLAINT"
};

export interface AfterSalesSectionProps {
  onCreateReferral?: (salutation?: string, mobile?: string) => void;
}

export function AfterSalesSection({ onCreateReferral }: AfterSalesSectionProps = {}) {
  const { hasPermission } = useCurrentAuth();
  const teamUsers = useTradeGovernanceStore((s) => s.teamUsers);
  const ensureTeamUsers = useTradeGovernanceStore((s) => s.ensureTeamUsers);
  const consumeIntent = useTradeGovernanceStore((s) => s.consumeIntent);

  const { page, handle, pageLabel, recordId } = useReWorkPage();
  const canManage = hasPermission("biz_real_estate:team");
  const canTrade = hasPermission("biz_real_estate:service");

  const [loading, setLoading] = useState(false);
  const [tickets, setTickets] = useState<ReAfterSalesTicketRow[]>([]);
  const [alerts, setAlerts] = useState<ReAlertItem[]>([]);
  const [orders, setOrders] = useState<ReOrderRow[]>([]);
  const [mortgageRows, setMortgageRows] = useState<WorkplaceRow[]>([]);
  const [mortgageModalRow, setMortgageModalRow] = useState<WorkplaceRow | null>(null);
  const [mortgageStageVal, setMortgageStageVal] = useState("BANK_APPROVED");

  const ticketPager = useClientPagination(tickets, 20);

  const [ticketDialogVisible, setTicketDialogVisible] = useState(false);
  const [ticketOrderId, setTicketOrderId] = useState<number | undefined>(undefined);
  const [ticketType, setTicketType] = useState("DEED_TRANSFER");
  const [ticketTitle, setTicketTitle] = useState("");
  const [ticketCommitment, setTicketCommitment] = useState("");
  const [ticketDeedStage] = useState("TAX_PAID");

  const [reassignFrom, setReassignFrom] = useState<number | undefined>(undefined);
  const [reassignTo, setReassignTo] = useState<number | undefined>(undefined);

  const [advanceDialogVisible, setAdvanceDialogVisible] = useState(false);
  const [activeTicket, setActiveTicket] = useState<ReAfterSalesTicketRow | null>(null);
  const [advDeedStage, setAdvDeedStage] = useState("DEED_ISSUED");
  const [advTicketStatus, setAdvTicketStatus] = useState("IN_PROGRESS");
  const [advResolutionNote, setAdvResolutionNote] = useState("");
  const [advReferralSalutation, setAdvReferralSalutation] = useState("");
  const [advReferralMobile, setAdvReferralMobile] = useState("");
  const [referralConfirm, setReferralConfirm] = useState<{ salutation: string; mobile?: string } | null>(null);

  const orderNoLabel = useCallback(
    (orderId?: number) => orders.find((o) => o.id === orderId)?.orderNo || `#${orderId || "-"}`,
    [orders]
  );

  const loadAfterSalesData = useCallback(async () => {
    setLoading(true);
    try {
      const [ticketRows, alertRows, orderRows, mortPage] = await Promise.all([
        listReAfterSalesTickets(undefined, recordId, TICKET_KINDS[page]),
        !handle && hasPermission("biz_real_estate:query") ? listReAlerts() : Promise.resolve([]),
        hasPermission("biz_real_estate:query") ? listReOrders() : Promise.resolve([]),
        page === "mortgages"
          ? workPageRows("aftersales/mortgages", { recordId, pageNo: 1, size: 30 }).catch(() => ({ rows: [], hasMore: false }))
          : Promise.resolve({ rows: [], hasMore: false })
      ]);
      setTickets(ticketRows);
      setAlerts(alertRows);
      setOrders(orderRows);
      setMortgageRows(mortPage.rows || []);
    } catch (e) {
      toast.error(errMsg(e, "未能读取工单"));
    } finally {
      setLoading(false);
    }
  }, [recordId, page, handle, hasPermission]);

  const openTicketModal = useCallback(
    (preOrderId?: number) => {
      setTicketOrderId(preOrderId);
      setTicketType(TICKET_KINDS[page] || "DEED_TRANSFER");
      setTicketTitle(preOrderId ? `${orderNoLabel(preOrderId)} 产证权证办理` : "");
      setTicketCommitment("");
      setTicketDialogVisible(true);
    },
    [page, orderNoLabel]
  );

  useEffect(() => {
    void (async () => {
      await Promise.all([
        canManage && (!handle || page === "handover") ? ensureTeamUsers() : Promise.resolve(),
        loadAfterSalesData()
      ]);
      const intent = consumeIntent("CREATE_TICKET");
      if (intent) openTicketModal(intent.orderId);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, recordId]);

  const submitTicket = async () => {
    if (!ticketOrderId || !ticketTitle.trim()) {
      toast.warning("请选择成交单并填写售后工单标题");
      return;
    }
    try {
      await createReAfterSalesTicket({
        orderId: ticketOrderId,
        ticketType,
        title: ticketTitle.trim(),
        commitmentText: ticketCommitment.trim() || undefined,
        deedStage: ticketDeedStage
      });
      toast.success("售后办证工单已创建");
      setTicketDialogVisible(false);
      await loadAfterSalesData();
    } catch (e) {
      toast.error(errMsg(e, "创建工单失败"));
    }
  };

  const openAdvanceModal = (ticket: ReAfterSalesTicketRow, forceReopen = false) => {
    setActiveTicket(ticket);
    setAdvDeedStage(ticket.deedStage === "TAX_PAID" ? "DEED_ISSUED" : "COMPLETED");
    setAdvTicketStatus(forceReopen ? "REOPENED" : ticket.deedStage === "DEED_ISSUED" ? "CLOSED" : "IN_PROGRESS");
    setAdvResolutionNote("");
    setAdvReferralSalutation("");
    setAdvReferralMobile("");
    setAdvanceDialogVisible(true);
  };

  const submitAdvanceTicket = async () => {
    if (!activeTicket) return;
    try {
      await updateReAfterSalesTicket(activeTicket.id, {
        deedStage: advDeedStage,
        ticketStatus: advTicketStatus,
        resolutionNote: advResolutionNote.trim() || `节点推进：${advDeedStage}`
      });
      toast.success("工单节点已更新");
      setAdvanceDialogVisible(false);
      await loadAfterSalesData();
      if (advReferralSalutation.trim()) {
        setReferralConfirm({
          salutation: advReferralSalutation.trim(),
          mobile: advReferralMobile.trim() || undefined
        });
      }
    } catch (e) {
      toast.error(errMsg(e, "更新工单失败"));
    }
  };

  const handleReassignDeparted = async () => {
    if (!reassignFrom || !reassignTo) {
      toast.warning("请选择离职专员与接手专员");
      return;
    }
    try {
      const count = await reassignReDepartedTickets(reassignFrom, reassignTo);
      toast.success(`已批量交接 ${count} 条未关闭售后工单`);
      await loadAfterSalesData();
    } catch (e) {
      toast.error(errMsg(e, "批量交接失败"));
    }
  };

  const openHandlerIds = useMemo(
    () => [...new Set(tickets.filter((t) => t.ticketStatus !== "CLOSED").map((t) => t.handlerUserId))],
    [tickets]
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-fg">{pageLabel || "售后服务与风险预警"}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {canTrade && (
            <Button variant="primary" size="sm" onClick={() => openTicketModal()}>
              + 新建售后/办证工单
            </Button>
          )}
          <Button variant="outline" size="sm" loading={loading} onClick={() => void loadAfterSalesData()}>
            刷新
          </Button>
        </div>
      </div>

      {canManage && (!handle || page === "handover") && (
        <SurfaceCard padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <strong className="text-fg">离职专员售后工单批量交接</strong>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                size="sm"
                className="w-[155px]"
                value={reassignFrom ? String(reassignFrom) : SENTINEL_NONE}
                onValueChange={(v) => setReassignFrom(v === SENTINEL_NONE ? undefined : Number(v))}
                options={[
                  { value: SENTINEL_NONE, label: "离职专员" },
                  ...openHandlerIds.map((id) => ({
                    value: String(id),
                    label: teamUsers.find((u) => u.id === id)?.nickname || `原经办人 #${id}`
                  }))
                ]}
              />
              <span className="text-fg-secondary">交接给</span>
              <Select
                size="sm"
                className="w-[155px]"
                value={reassignTo ? String(reassignTo) : SENTINEL_NONE}
                onValueChange={(v) => setReassignTo(v === SENTINEL_NONE ? undefined : Number(v))}
                options={[
                  { value: SENTINEL_NONE, label: "接手专员" },
                  ...teamUsers.map((u) => ({ value: String(u.id), label: u.nickname || u.username }))
                ]}
              />
              <Button variant="soft" size="sm" onClick={() => void handleReassignDeparted()}>
                一键交接全部未闭环工单
              </Button>
            </div>
          </div>
        </SurfaceCard>
      )}

      {/* 按揭办理嵌入式队列（对标 ReBusinessQueue source="aftersales/mortgages"） */}
      {page === "mortgages" && mortgageRows.length > 0 && (
        <SurfaceCard>
          <SectionCardHeader title={`按揭放款跟进队列 (${mortgageRows.length})`} />
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>成交单</th>
                <th className={TH_CLS}>当前按揭阶段</th>
                <th className={TH_CLS}>操作</th>
              </tr>
            </thead>
            <tbody>
              {mortgageRows.map((row) => (
                <tr key={row.id} className="hover:bg-surface-hover/50">
                  <td className={TD_CLS}>{String(row.orderNo || `#${row.orderId || row.id}`)}</td>
                  <td className={TD_CLS}>{String(row.mortgageStage || row.status || "-")}</td>
                  <td className={TD_CLS}>
                    <Button
                      size="xs"
                      variant="link"
                      onClick={() => {
                        setMortgageModalRow(row);
                        setMortgageStageVal(String(row.mortgageStage || "BANK_APPROVED"));
                      }}
                    >
                      推进按揭节点
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      )}

      <div className={`grid grid-cols-1 gap-3.5 ${!handle ? "lg:grid-cols-12" : ""}`}>
        <div className={!handle ? "lg:col-span-8" : ""}>
          <SurfaceCard>
            <SectionCardHeader title={`工单明细（${tickets.length}）`} />
            <DataTableShell>
              <thead>
                <tr>
                  <th className={TH_CLS}>工单编号</th>
                  <th className={TH_CLS}>关联成交单</th>
                  <th className={TH_CLS}>类型</th>
                  <th className={TH_CLS}>工单标题</th>
                  <th className={TH_CLS}>当前节点</th>
                  <th className={TH_CLS}>状态</th>
                  <th className={TH_CLS}>操作</th>
                </tr>
              </thead>
              <tbody>
                {!ticketPager.pagedRows.length ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-fg-muted">
                      暂无售后工单
                    </td>
                  </tr>
                ) : (
                  ticketPager.pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-hover/50">
                      <td className={TD_CLS}>{row.id}</td>
                      <td className={`${TD_CLS} font-mono`}>{orderNoLabel(row.orderId)}</td>
                      <td className={TD_CLS}>{row.ticketType}</td>
                      <td className={TD_CLS}>{row.title}</td>
                      <td className={TD_CLS}>{row.deedStage || "-"}</td>
                      <td className={TD_CLS}>
                        <StatusBadge
                          tone={
                            row.ticketStatus === "CLOSED"
                              ? "success"
                              : row.ticketStatus === "REOPENED"
                                ? "warning"
                                : "primary"
                          }
                        >
                          {row.ticketStatus}
                        </StatusBadge>
                      </td>
                      <td className={TD_CLS}>
                        {row.ticketStatus !== "CLOSED" ? (
                          <Button size="xs" variant="link" onClick={() => openAdvanceModal(row, false)}>
                            办理
                          </Button>
                        ) : (
                          <Button size="xs" variant="link" onClick={() => openAdvanceModal(row, true)}>
                            重开工单
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </DataTableShell>
            <ReTablePager
              page={ticketPager.page}
              size={ticketPager.size}
              total={ticketPager.total}
              onPageChange={ticketPager.setPage}
              onSizeChange={ticketPager.setSize}
            />
          </SurfaceCard>
        </div>

        {!handle && (
          <div className="lg:col-span-4">
            <SurfaceCard>
              <SectionCardHeader title={`SLA 超时与全平台异常预警（${alerts.length}）`} />
              {!alerts.length ? (
                <EmptyState title="当前无异常预警" />
              ) : (
                <div className="divide-y divide-dashed divide-line-subtle text-xs">
                  {alerts.map((a, idx) => (
                    <div key={idx} className="flex items-center gap-2 py-2">
                      <StatusBadge tone={a.severity === "HIGH" ? "danger" : "warning"}>{a.severity}</StatusBadge>
                      <span className="text-fg">{a.title}</span>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        )}
      </div>

      {/* 新建售后工单弹窗 */}
      <ModalDialog
        open={ticketDialogVisible}
        onOpenChange={setTicketDialogVisible}
        title="新建售后与办证工单"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setTicketDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitTicket()}>
              保存工单
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">关联成交单</span>
            <Select
              size="sm"
              value={ticketOrderId ? String(ticketOrderId) : SENTINEL_NONE}
              onValueChange={(v) => setTicketOrderId(v === SENTINEL_NONE ? undefined : Number(v))}
              options={[
                { value: SENTINEL_NONE, label: "请选择成交单" },
                ...orders.map((o) => ({ value: String(o.id), label: o.orderNo }))
              ]}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">工单类型</span>
            <Select
              size="sm"
              value={ticketType}
              onValueChange={setTicketType}
              options={[
                { value: "DEED_TRANSFER", label: "权证与产证办理" },
                { value: "COMPLAINT", label: "投诉与维保处理" },
                { value: "CONTRACT_HANDOVER", label: "签约交接" },
                { value: "MORTGAGE", label: "按揭跟进" },
                { value: "HANDOVER", label: "交付验房" }
              ]}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">工单标题 *</span>
            <Input value={ticketTitle} onChange={(e) => setTicketTitle(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">服务承诺</span>
            <Input value={ticketCommitment} onChange={(e) => setTicketCommitment(e.target.value)} />
          </label>
        </div>
      </ModalDialog>

      {/* 推进售后进度弹窗 */}
      <ModalDialog
        open={advanceDialogVisible}
        onOpenChange={setAdvanceDialogVisible}
        title="推进售后进度与老带新回流"
        maxWidth="520px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setAdvanceDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitAdvanceTicket()}>
              保存进度
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">最新办证节点</span>
            <Select
              size="sm"
              value={advDeedStage}
              onValueChange={setAdvDeedStage}
              options={[
                { value: "WEB_FILED", label: "网签已备案" },
                { value: "BANK_DISBURSED", label: "按揭已放款" },
                { value: "TAX_PAID", label: "契税已缴" },
                { value: "DOCS_SUBMITTED", label: "网签备件已交" },
                { value: "DEED_ISSUED", label: "不动产权证已出" },
                { value: "COMPLETED", label: "完结归档" }
              ]}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">工单状态</span>
            <SegmentedTabs
              size="sm"
              value={advTicketStatus}
              onChange={setAdvTicketStatus}
              options={[
                { value: "IN_PROGRESS", label: "办理中" },
                { value: "DEVELOPER_FOLLOWUP", label: "转开发商" },
                { value: "REOPENED", label: "回访重开" },
                { value: "CLOSED", label: "确认结案" }
              ]}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">办理回执说明</span>
            <Textarea rows={2} value={advResolutionNote} onChange={(e) => setAdvResolutionNote(e.target.value)} />
          </label>
          <div className="border-t border-line-subtle pt-2.5 text-[11px] font-medium text-fg-muted">
            顺便记录转介绍新线索（可选）
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">被介绍人称呼</span>
            <Input
              value={advReferralSalutation}
              onChange={(e) => setAdvReferralSalutation(e.target.value)}
              placeholder="如有老带新朋友，可直接填写"
            />
          </label>
          {advReferralSalutation && (
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">联系电话</span>
              <Input value={advReferralMobile} onChange={(e) => setAdvReferralMobile(e.target.value)} />
            </label>
          )}
        </div>
      </ModalDialog>

      {/* 按揭进度推进弹窗 */}
      <ModalDialog
        open={Boolean(mortgageModalRow)}
        onOpenChange={(o) => {
          if (!o) setMortgageModalRow(null);
        }}
        title="推进按揭节点"
        maxWidth="420px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setMortgageModalRow(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                if (!mortgageModalRow) return;
                try {
                  await updateReMortgageStage(mortgageModalRow.orderId || mortgageModalRow.id, mortgageStageVal);
                  toast.success("按揭节点已更新");
                  setMortgageModalRow(null);
                  await loadAfterSalesData();
                } catch (e) {
                  toast.error(errMsg(e, "更新按揭节点失败"));
                }
              }}
            >
              确认保存
            </Button>
          </>
        }
      >
        <Select
          size="sm"
          value={mortgageStageVal}
          onValueChange={setMortgageStageVal}
          options={[
            { value: "SUBMITTED", label: "资料已送银行" },
            { value: "BANK_APPROVED", label: "银行已批贷" },
            { value: "MORTGAGE_REGISTERED", label: "已完成抵押登记" },
            { value: "BANK_DISBURSED", label: "银行已放款" },
            { value: "REJECTED", label: "银行拒贷" }
          ]}
        />
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(referralConfirm)}
        onOpenChange={(o) => {
          if (!o) setReferralConfirm(null);
        }}
        title="老带新转介绍回流"
        description={
          referralConfirm
            ? `工单已更新，是否立即为转介绍线索「${referralConfirm.salutation}」跳转客户建档？`
            : ""
        }
        onConfirm={() => {
          if (referralConfirm) {
            onCreateReferral?.(referralConfirm.salutation, referralConfirm.mobile);
          }
          setReferralConfirm(null);
        }}
      />
    </section>
  );
}
