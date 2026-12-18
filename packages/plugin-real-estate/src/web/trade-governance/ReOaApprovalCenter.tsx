import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Button,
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
  decideReSubtreeApproval,
  listReStoreOaItems,
  listReSubtreeApprovals,
  listReSubtreePeers,
  reviewReStoreOaItem,
  submitReLeaveDelegation,
  submitReStoreOaItem,
  type ReSubtreeApprovalItem,
  type ReSubtreePeerOption
} from "../../api";
import { formatExactMoney } from "../../utils/re-money";
import {
  DataTableShell,
  PromptModal,
  ReTablePager,
  SENTINEL_ALL,
  SENTINEL_NONE,
  TD_CLS,
  TH_CLS,
  errMsg,
  formatDateTimeLocal,
  localDay,
  useClientPagination,
  useCurrentAuth,
  useTradeGovernanceStore
} from "./_shared";

type ApplyKind = "LEAVE" | "EXPENSE_REIMBURSE" | "PURCHASE" | "SEAL_USE" | "TRAVEL_APPLY";

const OA_KIND_LABELS: Record<string, string> = {
  EXPENSE_REIMBURSE: "门店报销",
  PURCHASE: "采购付款",
  SEAL_USE: "案场用印",
  TRAVEL_APPLY: "公出审批",
  NOTICE_ACK: "公告签收",
  TRAINING: "会议培训",
  QUOTE: "特批折扣",
  LEAVE: "请假代班",
  COOP: "跨店联卖"
};

const OA_STATUS_META: Record<
  string,
  { label: string; tone: "warning" | "success" | "danger" | "neutral" }
> = {
  PENDING: { label: "待审批", tone: "warning" },
  PROPOSED: { label: "待确认", tone: "warning" },
  APPROVED: { label: "已通过", tone: "success" },
  CONFIRMED: { label: "已通过", tone: "success" },
  REJECTED: { label: "已驳回", tone: "danger" }
};

interface UnifiedTodoRow {
  uid: string;
  source: "BIZ" | "OA";
  itemType: "QUOTE" | "LEAVE" | "COOP" | "OA";
  subTypeLabel: string;
  itemId: number;
  title: string;
  applicantName: string;
  summary: string;
  amount: number;
  createdAt: string;
  workflowInstanceId?: number | null;
}

export interface ReOaApprovalCenterProps {
  mode?: string;
  workflows?: Array<{ id: number; processName: string }>;
}

export function ReOaApprovalCenter({ mode, workflows }: ReOaApprovalCenterProps) {
  const { user, hasPermission } = useCurrentAuth();
  const projects = useTradeGovernanceStore((s) => s.projects);
  const ensureProjects = useTradeGovernanceStore((s) => s.ensureProjects);

  const canReviewOa =
    hasPermission("biz_real_estate:oa_review") ||
    hasPermission("biz_real_estate:manage") ||
    hasPermission("biz_real_estate:governance");
  const canTeamApprove =
    hasPermission("biz_real_estate:manage") ||
    hasPermission("biz_real_estate:governance") ||
    hasPermission("biz_real_estate:assign");
  const currentUserId = user?.userId;

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<"todo" | "mine" | "all">("todo");
  const [todoTypeFilter, setTodoTypeFilter] = useState<"ALL" | "QUOTE" | "LEAVE" | "COOP" | "OA">("ALL");
  const [ledgerKindFilter, setLedgerKindFilter] = useState<string>("ALL");
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState<string>("ALL");
  const [keyword, setKeyword] = useState("");

  const [oaItems, setOaItems] = useState<any[]>([]);
  const [bizApprovals, setBizApprovals] = useState<ReSubtreeApprovalItem[]>([]);
  const [peers, setPeers] = useState<ReSubtreePeerOption[]>([]);

  // 发起新申请弹窗
  const [applyDialogVisible, setApplyDialogVisible] = useState(false);
  const [applyKind, setApplyKind] = useState<ApplyKind>("EXPENSE_REIMBURSE");

  const defaultDeliveryDate = useMemo(() => localDay(new Date(Date.now() + 3 * 86400_000)), []);
  const [applyForm, setApplyForm] = useState({
    projectId: undefined as number | undefined,
    workflowDefinitionId: undefined as number | undefined,
    leaveStart: "",
    leaveEnd: "",
    delegateUserId: undefined as number | undefined,
    leaveReason: "",
    expenseCategory: "物料印刷",
    expenseDate: localDay(),
    expenseAmount: 0,
    expenseReason: "",
    supplierName: "",
    purchaseItems: "",
    purchaseAmount: 0,
    deliveryDate: defaultDeliveryDate,
    sealDocName: "",
    sealType: "公司公章",
    sealCopies: 1,
    sealPurpose: "",
    travelDest: "",
    travelStart: "",
    travelEnd: "",
    travelReason: "",
    travelBudget: 0
  });

  // 驳回原因弹窗
  const [rejectTarget, setRejectTarget] = useState<UnifiedTodoRow | null>(null);
  const [rejectLoading, setRejectLoading] = useState(false);

  useEffect(() => {
    void ensureProjects();
  }, [ensureProjects]);

  useEffect(() => {
    if (mode === "oa/expenses") {
      setActiveTab("all");
      setLedgerKindFilter("EXPENSE_REIMBURSE");
    } else if (mode === "oa/purchasing") {
      setActiveTab("all");
      setLedgerKindFilter("PURCHASE");
    } else {
      setActiveTab("todo");
      setLedgerKindFilter("ALL");
    }
  }, [mode]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [oaRes, bizRes, peerRes] = await Promise.all([
        listReStoreOaItems().catch(() => []),
        listReSubtreeApprovals({}).catch(() => []),
        listReSubtreePeers().catch(() => [])
      ]);
      setOaItems(oaRes || []);
      setBizApprovals(bizRes || []);
      setPeers(peerRes || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const unifiedTodos = useMemo<UnifiedTodoRow[]>(() => {
    const rows: UnifiedTodoRow[] = [];
    for (const b of bizApprovals) {
      rows.push({
        uid: `BIZ-${b.itemType}-${b.itemId}`,
        source: "BIZ",
        itemType: b.itemType,
        subTypeLabel: OA_KIND_LABELS[b.itemType] || b.itemType,
        itemId: b.itemId,
        title: b.title,
        applicantName: b.applicantName || "-",
        summary: b.summary || "-",
        amount: Number(b.amount || 0),
        createdAt: b.createdAt || ""
      });
    }
    for (const oa of oaItems) {
      if (oa.status === "PENDING" && oa.applicantUserId !== currentUserId) {
        rows.push({
          uid: `OA-${oa.id}`,
          source: "OA",
          itemType: "OA",
          subTypeLabel: OA_KIND_LABELS[oa.oaKind] || oa.oaKind,
          itemId: oa.id,
          title: oa.title,
          applicantName: oa.applicantUserName || `员工#${oa.applicantUserId || "-"}`,
          summary: oa.amount ? `申请金额 ${formatExactMoney(oa.amount)}` : "无金额审批项",
          amount: Number(oa.amount || 0),
          createdAt: oa.createdAt || "",
          workflowInstanceId: oa.workflowInstanceId
        });
      }
    }
    return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }, [bizApprovals, oaItems, currentUserId]);

  const filteredTodos = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return unifiedTodos.filter((r) => {
      if (todoTypeFilter !== "ALL" && r.itemType !== todoTypeFilter) return false;
      if (kw && !`${r.title} ${r.applicantName} ${r.summary}`.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [unifiedTodos, todoTypeFilter, keyword]);

  const myItems = useMemo(
    () => oaItems.filter((r) => !currentUserId || r.applicantUserId === currentUserId),
    [oaItems, currentUserId]
  );

  const filteredLedger = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return oaItems.filter((r) => {
      if (ledgerKindFilter !== "ALL" && r.oaKind !== ledgerKindFilter) return false;
      if (ledgerStatusFilter !== "ALL" && r.status !== ledgerStatusFilter) return false;
      if (kw && !String(r.title || "").toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [oaItems, ledgerKindFilter, ledgerStatusFilter, keyword]);

  const {
    page: todoPage,
    setPage: setTodoPage,
    size: todoSize,
    setSize: setTodoSize,
    total: todoTotal,
    pagedRows: pagedTodos
  } = useClientPagination(filteredTodos, 20);

  const activeLedgerSource = activeTab === "mine" ? myItems : filteredLedger;
  const {
    page: ledgerPage,
    setPage: setLedgerPage,
    size: ledgerSize,
    setSize: setLedgerSize,
    total: ledgerTotal,
    pagedRows: pagedLedger
  } = useClientPagination(activeLedgerSource, 20);

  const openApply = (kind: ApplyKind) => {
    setApplyKind(kind);
    setApplyForm((prev) => ({
      ...prev,
      leaveReason: "",
      expenseReason: "",
      expenseAmount: 0,
      supplierName: "",
      purchaseItems: "",
      purchaseAmount: 0,
      sealDocName: "",
      sealCopies: 1,
      sealPurpose: "",
      travelDest: "",
      travelReason: "",
      travelBudget: 0
    }));
    setApplyDialogVisible(true);
  };

  const handleSubmitApply = async () => {
    setSubmitting(true);
    try {
      if (applyKind === "LEAVE") {
        if (!applyForm.leaveStart || !applyForm.leaveEnd || !applyForm.leaveReason.trim()) {
          toast.warning("请填写请假起止时间与请假事由");
          return;
        }
        const normalizeDt = (s: string) => (s.length === 16 ? `${s}:00` : s);
        await submitReLeaveDelegation({
          startAt: normalizeDt(applyForm.leaveStart),
          endAt: normalizeDt(applyForm.leaveEnd),
          reason: applyForm.leaveReason.trim(),
          delegateUserId: applyForm.delegateUserId
        });
        toast.success("请假代班申请已提交审批");
      } else if (applyKind === "EXPENSE_REIMBURSE") {
        if (!applyForm.expenseReason.trim() || Number(applyForm.expenseAmount) <= 0) {
          toast.warning("请填写报销事由与大于 0 的报销金额");
          return;
        }
        const title = `[${applyForm.expenseCategory}] ${applyForm.expenseReason.trim()}（${applyForm.expenseDate}）`;
        await submitReStoreOaItem({
          oaKind: "EXPENSE_REIMBURSE",
          title,
          amount: Number(applyForm.expenseAmount),
          projectId: applyForm.projectId,
          workflowDefinitionId: applyForm.workflowDefinitionId
        });
        toast.success("门店报销申请已提交");
      } else if (applyKind === "PURCHASE") {
        if (
          !applyForm.supplierName.trim() ||
          !applyForm.purchaseItems.trim() ||
          Number(applyForm.purchaseAmount) <= 0
        ) {
          toast.warning("请填写供应商、采购明细与付款金额");
          return;
        }
        const title = `[采购·${applyForm.supplierName.trim()}] ${applyForm.purchaseItems.trim()}（期望交付 ${applyForm.deliveryDate}）`;
        await submitReStoreOaItem({
          oaKind: "PURCHASE",
          title,
          amount: Number(applyForm.purchaseAmount),
          projectId: applyForm.projectId,
          workflowDefinitionId: applyForm.workflowDefinitionId
        });
        toast.success("采购付款申请已提交");
      } else if (applyKind === "SEAL_USE") {
        if (!applyForm.sealDocName.trim() || !applyForm.sealPurpose.trim()) {
          toast.warning("请填写用印文件名称与用途说明");
          return;
        }
        const title = `[${applyForm.sealType}·${applyForm.sealCopies}份] ${applyForm.sealDocName.trim()} - ${applyForm.sealPurpose.trim()}`;
        await submitReStoreOaItem({
          oaKind: "SEAL_USE",
          title,
          projectId: applyForm.projectId,
          workflowDefinitionId: applyForm.workflowDefinitionId
        });
        toast.success("案场用印申请已提交");
      } else {
        if (!applyForm.travelDest.trim() || !applyForm.travelReason.trim()) {
          toast.warning("请填写外出地点与公出事由");
          return;
        }
        const dateStr =
          applyForm.travelStart && applyForm.travelEnd
            ? `${applyForm.travelStart}~${applyForm.travelEnd}`
            : applyForm.travelStart || "近期";
        const title = `[公出·${applyForm.travelDest.trim()}] ${applyForm.travelReason.trim()}（${dateStr}）`;
        await submitReStoreOaItem({
          oaKind: "TRAVEL_APPLY",
          title,
          amount: Number(applyForm.travelBudget || 0) || undefined,
          projectId: applyForm.projectId,
          workflowDefinitionId: applyForm.workflowDefinitionId
        });
        toast.success("公出审批申请已提交");
      }
      setApplyDialogVisible(false);
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "提交申请失败"));
    } finally {
      setSubmitting(false);
    }
  };

  const executeApproval = async (row: UnifiedTodoRow, approved: boolean, note?: string) => {
    try {
      if (row.source === "BIZ" && row.itemType !== "OA") {
        await decideReSubtreeApproval({
          itemType: row.itemType,
          itemId: row.itemId,
          approved,
          comment: note || undefined
        });
      } else {
        await reviewReStoreOaItem(row.itemId, approved);
      }
      toast.success(approved ? "已审批通过" : "已驳回申请");
      await loadAll();
    } catch (e) {
      toast.error(errMsg(e, "审批办理失败"));
    }
  };

  const handleConfirmReject = async (reasonText: string) => {
    if (!rejectTarget) return;
    setRejectLoading(true);
    try {
      await executeApproval(rejectTarget, false, reasonText);
      setRejectTarget(null);
    } finally {
      setRejectLoading(false);
    }
  };

  return (
    <section className="space-y-3.5">
      {/* 发起新申请快捷入口栏 */}
      <SurfaceCard className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-[13px] font-semibold text-fg">发起新申请：</strong>
            <Button size="xs" variant="soft" onClick={() => openApply("LEAVE")}>
              请假 / 代班
            </Button>
            <Button size="xs" variant="outline" onClick={() => openApply("EXPENSE_REIMBURSE")}>
              门店报销
            </Button>
            <Button size="xs" variant="outline" onClick={() => openApply("PURCHASE")}>
              采购付款
            </Button>
            <Button size="xs" variant="outline" onClick={() => openApply("SEAL_USE")}>
              案场用印
            </Button>
            <Button size="xs" variant="outline" onClick={() => openApply("TRAVEL_APPLY")}>
              公出审批
            </Button>
          </div>
          <Button size="xs" variant="ghost" loading={loading} onClick={() => void loadAll()}>
            刷新
          </Button>
        </div>
      </SurfaceCard>

      {/* 3 大审批视角 */}
      <SurfaceCard className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-3">
          <SegmentedTabs
            size="sm"
            value={activeTab}
            onChange={(v) => setActiveTab(v)}
            options={[
              {
                value: "todo",
                label: "待我审批",
                badge: unifiedTodos.length > 0 ? unifiedTodos.length : undefined
              },
              { value: "mine", label: `我发起的 (${myItems.length})` },
              { value: "all", label: `门店 OA 台账 (${oaItems.length})` }
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "todo" && (
              <SegmentedTabs
                size="sm"
                value={todoTypeFilter}
                onChange={(v) => setTodoTypeFilter(v)}
                options={[
                  { value: "ALL", label: "全部" },
                  { value: "QUOTE", label: "特批折扣" },
                  { value: "LEAVE", label: "请假代班" },
                  { value: "COOP", label: "跨店联卖" },
                  { value: "OA", label: "门店 OA" }
                ]}
              />
            )}

            {activeTab === "all" && (
              <>
                <Select
                  size="sm"
                  className="w-[115px]"
                  value={ledgerKindFilter === "ALL" ? SENTINEL_ALL : ledgerKindFilter}
                  onValueChange={(v) => setLedgerKindFilter(v === SENTINEL_ALL ? "ALL" : v)}
                  options={[
                    { value: SENTINEL_ALL, label: "全部类型" },
                    { value: "EXPENSE_REIMBURSE", label: "门店报销" },
                    { value: "PURCHASE", label: "采购付款" },
                    { value: "SEAL_USE", label: "案场用印" },
                    { value: "TRAVEL_APPLY", label: "公出审批" }
                  ]}
                />
                <Select
                  size="sm"
                  className="w-[105px]"
                  value={ledgerStatusFilter === "ALL" ? SENTINEL_ALL : ledgerStatusFilter}
                  onValueChange={(v) => setLedgerStatusFilter(v === SENTINEL_ALL ? "ALL" : v)}
                  options={[
                    { value: SENTINEL_ALL, label: "全部状态" },
                    { value: "PENDING", label: "待审批" },
                    { value: "APPROVED", label: "已通过" },
                    { value: "REJECTED", label: "已驳回" }
                  ]}
                />
              </>
            )}

            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索标题/申请人"
              className="h-8 w-[170px] text-xs"
            />
          </div>
        </div>

        {activeTab === "todo" ? (
          <>
            {pagedTodos.length === 0 ? (
              <EmptyState title="当前没有需要您处理的待审批事项" />
            ) : (
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>审批类别</th>
                    <th className={TH_CLS}>审批事项</th>
                    <th className={TH_CLS}>申请人</th>
                    <th className={TH_CLS}>详情摘要</th>
                    <th className={TH_CLS}>提交时间</th>
                    <th className={`${TH_CLS} text-center`}>办理</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedTodos.map((row) => {
                    const tone =
                      row.itemType === "QUOTE"
                        ? "danger"
                        : row.itemType === "LEAVE"
                          ? "warning"
                          : row.itemType === "COOP"
                            ? "primary"
                            : "neutral";
                    const canAct =
                      (row.source === "BIZ" && canTeamApprove) ||
                      (row.source === "OA" && canReviewOa && !row.workflowInstanceId);
                    return (
                      <tr key={row.uid} className="hover:bg-surface-subtle/50">
                        <td className={TD_CLS}>
                          <StatusBadge tone={tone}>{row.subTypeLabel}</StatusBadge>
                        </td>
                        <td className={`${TD_CLS} max-w-[240px] truncate font-medium`} title={row.title}>
                          {row.title}
                        </td>
                        <td className={TD_CLS}>{row.applicantName}</td>
                        <td className={`${TD_CLS} max-w-[220px] truncate text-fg-secondary`} title={row.summary}>
                          {row.summary}
                        </td>
                        <td className={`${TD_CLS} whitespace-nowrap tabular-nums text-fg-muted`}>
                          {formatDateTimeLocal(row.createdAt, false)}
                        </td>
                        <td className={`${TD_CLS} text-center`}>
                          {canAct ? (
                            <div className="inline-flex items-center gap-2">
                              <Button
                                size="xs"
                                variant="link"
                                className="text-emerald-600"
                                onClick={() => void executeApproval(row, true)}
                              >
                                同意
                              </Button>
                              <Button
                                size="xs"
                                variant="link"
                                className="text-rose-600"
                                onClick={() => setRejectTarget(row)}
                              >
                                驳回
                              </Button>
                            </div>
                          ) : row.workflowInstanceId ? (
                            <Link
                              to={`/workflow?instanceId=${row.workflowInstanceId}`}
                              className="text-xs text-primary hover:underline"
                            >
                              查看流程 #{row.workflowInstanceId}
                            </Link>
                          ) : (
                            <span className="text-fg-muted">待上级办理</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTableShell>
            )}
            <ReTablePager
              page={todoPage}
              size={todoSize}
              total={todoTotal}
              onPageChange={setTodoPage}
              onSizeChange={setTodoSize}
            />
          </>
        ) : (
          <>
            {pagedLedger.length === 0 ? (
              <EmptyState title="暂无申请记录，可点击上方按钮快速发起" />
            ) : (
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>申请类型</th>
                    <th className={TH_CLS}>申请事由与明细</th>
                    <th className={TH_CLS}>申请金额</th>
                    <th className={TH_CLS}>当前状态</th>
                    <th className={TH_CLS}>审批进度</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedLedger.map((row) => {
                    const st = OA_STATUS_META[row.status];
                    return (
                      <tr key={row.id} className="hover:bg-surface-subtle/50">
                        <td className={TD_CLS}>
                          <StatusBadge tone="neutral">{OA_KIND_LABELS[row.oaKind] || row.oaKind}</StatusBadge>
                        </td>
                        <td className={`${TD_CLS} max-w-[320px] truncate`} title={row.title}>
                          {row.title}
                        </td>
                        <td className={`${TD_CLS} font-semibold tabular-nums`}>
                          {row.amount ? formatExactMoney(row.amount) : "—"}
                        </td>
                        <td className={TD_CLS}>
                          <StatusBadge tone={st?.tone || "neutral"}>{st?.label || row.status}</StatusBadge>
                        </td>
                        <td className={TD_CLS}>
                          {row.workflowInstanceId ? (
                            <Link
                              to={`/workflow?instanceId=${row.workflowInstanceId}`}
                              className="text-xs text-primary hover:underline"
                            >
                              查看审批流 #{row.workflowInstanceId}
                            </Link>
                          ) : (
                            <span className="text-fg-muted">
                              {row.status === "PENDING" ? "等待直属主管审批" : "已办结归档"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTableShell>
            )}
            <ReTablePager
              page={ledgerPage}
              size={ledgerSize}
              total={ledgerTotal}
              onPageChange={setLedgerPage}
              onSizeChange={setLedgerSize}
            />
          </>
        )}
      </SurfaceCard>

      {/* 5 类业务各自独立规范发起弹窗 */}
      <ModalDialog
        open={applyDialogVisible}
        onOpenChange={setApplyDialogVisible}
        title={`发起申请 · ${OA_KIND_LABELS[applyKind] || applyKind}`}
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setApplyDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={submitting} onClick={() => void handleSubmitApply()}>
              提交审批
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {applyKind === "LEAVE" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">开始时间 *</label>
                  <Input
                    type="datetime-local"
                    value={applyForm.leaveStart}
                    onChange={(e) => setApplyForm((f) => ({ ...f, leaveStart: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">结束时间 *</label>
                  <Input
                    type="datetime-local"
                    value={applyForm.leaveEnd}
                    onChange={(e) => setApplyForm((f) => ({ ...f, leaveEnd: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">带看代班人</label>
                <Select
                  size="sm"
                  value={applyForm.delegateUserId ? String(applyForm.delegateUserId) : SENTINEL_NONE}
                  onValueChange={(v) =>
                    setApplyForm((f) => ({ ...f, delegateUserId: v === SENTINEL_NONE ? undefined : Number(v) }))
                  }
                  options={[
                    { value: SENTINEL_NONE, label: "选择请假期间代接客户的同事（选填）" },
                    ...peers.map((p) => ({
                      value: String(p.userId),
                      label: `${p.userName}（${p.deptName}）`
                    }))
                  ]}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">请假事由 *</label>
                <Textarea
                  rows={3}
                  value={applyForm.leaveReason}
                  onChange={(e) => setApplyForm((f) => ({ ...f, leaveReason: e.target.value }))}
                  placeholder="请填写请假原因与客户交接说明"
                />
              </div>
            </>
          )}

          {applyKind === "EXPENSE_REIMBURSE" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">费用类别 *</label>
                  <Select
                    size="sm"
                    value={applyForm.expenseCategory}
                    onValueChange={(v) => setApplyForm((f) => ({ ...f, expenseCategory: v }))}
                    options={[
                      { value: "物料印刷", label: "物料印刷" },
                      { value: "客户招待", label: "客户招待" },
                      { value: "交通差旅", label: "交通差旅" },
                      { value: "活动推广", label: "活动推广" },
                      { value: "办公耗材", label: "办公耗材" }
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">发生日期 *</label>
                  <Input
                    type="date"
                    value={applyForm.expenseDate}
                    onChange={(e) => setApplyForm((f) => ({ ...f, expenseDate: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">报销金额（元）*</label>
                <Input
                  type="number"
                  min={0}
                  step={100}
                  value={applyForm.expenseAmount}
                  onChange={(e) => setApplyForm((f) => ({ ...f, expenseAmount: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">费用说明 *</label>
                <Textarea
                  rows={2}
                  value={applyForm.expenseReason}
                  onChange={(e) => setApplyForm((f) => ({ ...f, expenseReason: e.target.value }))}
                  placeholder="如：玉带湾加推活动展架与户型单页印刷费"
                />
              </div>
            </>
          )}

          {applyKind === "PURCHASE" && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">供应商名称 *</label>
                <Input
                  value={applyForm.supplierName}
                  onChange={(e) => setApplyForm((f) => ({ ...f, supplierName: e.target.value }))}
                  placeholder="如：华彩广告制作有限公司"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">采购明细 *</label>
                <Textarea
                  rows={2}
                  value={applyForm.purchaseItems}
                  onChange={(e) => setApplyForm((f) => ({ ...f, purchaseItems: e.target.value }))}
                  placeholder="填写物品名称、规格、数量等明细"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">付款金额（元）*</label>
                  <Input
                    type="number"
                    min={0}
                    step={500}
                    value={applyForm.purchaseAmount}
                    onChange={(e) => setApplyForm((f) => ({ ...f, purchaseAmount: Number(e.target.value) || 0 }))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">期望交付日</label>
                  <Input
                    type="date"
                    value={applyForm.deliveryDate}
                    onChange={(e) => setApplyForm((f) => ({ ...f, deliveryDate: e.target.value }))}
                  />
                </div>
              </div>
            </>
          )}

          {applyKind === "SEAL_USE" && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">用印文件 *</label>
                <Input
                  value={applyForm.sealDocName}
                  onChange={(e) => setApplyForm((f) => ({ ...f, sealDocName: e.target.value }))}
                  placeholder="如：玉带湾渠道分销补充协议"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">印章类型 *</label>
                  <Select
                    size="sm"
                    value={applyForm.sealType}
                    onValueChange={(v) => setApplyForm((f) => ({ ...f, sealType: v }))}
                    options={[
                      { value: "公司公章", label: "公司公章" },
                      { value: "合同专用章", label: "合同专用章" },
                      { value: "财务专用章", label: "财务专用章" },
                      { value: "法人私章", label: "法人私章" }
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">用印份数 *</label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={applyForm.sealCopies}
                    onChange={(e) =>
                      setApplyForm((f) => ({ ...f, sealCopies: Math.max(1, Math.min(100, Number(e.target.value) || 1)) }))
                    }
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">用印用途 *</label>
                <Textarea
                  rows={2}
                  value={applyForm.sealPurpose}
                  onChange={(e) => setApplyForm((f) => ({ ...f, sealPurpose: e.target.value }))}
                  placeholder="说明合作方及用印具体用途"
                />
              </div>
            </>
          )}

          {applyKind === "TRAVEL_APPLY" && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">外出地点 *</label>
                <Input
                  value={applyForm.travelDest}
                  onChange={(e) => setApplyForm((f) => ({ ...f, travelDest: e.target.value }))}
                  placeholder="如：秦皇岛海港区住建局 / 合作银行支行"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">出发日期</label>
                  <Input
                    type="date"
                    value={applyForm.travelStart}
                    onChange={(e) => setApplyForm((f) => ({ ...f, travelStart: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">返回日期</label>
                  <Input
                    type="date"
                    value={applyForm.travelEnd}
                    onChange={(e) => setApplyForm((f) => ({ ...f, travelEnd: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">公出事由 *</label>
                <Textarea
                  rows={2}
                  value={applyForm.travelReason}
                  onChange={(e) => setApplyForm((f) => ({ ...f, travelReason: e.target.value }))}
                  placeholder="说明外出办理事项"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">预计差旅费（元）</label>
                <Input
                  type="number"
                  min={0}
                  step={100}
                  value={applyForm.travelBudget}
                  onChange={(e) => setApplyForm((f) => ({ ...f, travelBudget: Number(e.target.value) || 0 }))}
                />
              </div>
            </>
          )}

          {applyKind !== "LEAVE" && (
            <div className="grid grid-cols-1 gap-3 border-t border-line-subtle pt-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-fg-secondary">关联项目</label>
                <Select
                  size="sm"
                  value={applyForm.projectId ? String(applyForm.projectId) : SENTINEL_NONE}
                  onValueChange={(v) =>
                    setApplyForm((f) => ({ ...f, projectId: v === SENTINEL_NONE ? undefined : Number(v) }))
                  }
                  options={[
                    { value: SENTINEL_NONE, label: "选填，关联在售楼盘项目" },
                    ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
                  ]}
                />
              </div>
              {workflows && workflows.length > 0 && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-fg-secondary">审批流程</label>
                  <Select
                    size="sm"
                    value={applyForm.workflowDefinitionId ? String(applyForm.workflowDefinitionId) : SENTINEL_NONE}
                    onValueChange={(v) =>
                      setApplyForm((f) => ({
                        ...f,
                        workflowDefinitionId: v === SENTINEL_NONE ? undefined : Number(v)
                      }))
                    }
                    options={[
                      { value: SENTINEL_NONE, label: "默认直属主管审批" },
                      ...workflows.map((w) => ({ value: String(w.id), label: w.processName }))
                    ]}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </ModalDialog>

      <PromptModal
        open={Boolean(rejectTarget)}
        onOpenChange={(v) => {
          if (!v) setRejectTarget(null);
        }}
        title="驳回审批"
        description="请输入驳回原因："
        placeholder="请说明驳回依据"
        confirmLabel="确认驳回"
        danger
        required={false}
        loading={rejectLoading}
        onConfirm={handleConfirmReject}
      />
    </section>
  );
}
