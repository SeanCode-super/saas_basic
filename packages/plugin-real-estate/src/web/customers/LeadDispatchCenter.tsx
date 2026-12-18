import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  EmptyState,
  Input,
  ModalDialog,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import {
  dispatchReCompanyLead,
  getReLeadDispatchLedger,
  listReLeadDispatchHistory,
  listReLeadDispatchTargets,
  nudgeReDispatchedLead,
  reassignReDispatchedLead,
  type ReLeadDispatchHistoryItem,
  type ReLeadDispatchLedgerResponse,
  type ReLeadDispatchRow,
  type ReSubtreePeerOption
} from "../../api";
import { PromptModal, ReTablePager, useClientPagination } from "./_shared";
import { ReFollowUpHistory } from "./ReFollowUpHistory";

type StatusTab = "ALL" | "UNCONTACTED" | "FOLLOWING" | "OVERDUE" | "DEAL" | "LOST";

const STAGE_LABELS: Record<string, string> = {
  NEW: "新建待联系",
  CONTACTED: "已联系确认",
  VISITED: "已到访带看",
  QUOTED: "已报价选房",
  NEGOTIATING: "方案谈判中",
  SUBSCRIBED: "已认购锁房",
  DEAL: "已签约成交",
  LOST: "已流失归档"
};

const LEAD_DISPATCH_CHANNELS = [
  "抖音/短视频线索",
  "百度/搜索投放",
  "案场来电",
  "渠道转介",
  "线下展会",
  "公司资源下发"
];

function stageLabel(stage?: string): string {
  return (stage && STAGE_LABELS[stage]) || stage || "待跟进";
}

function stageTone(stage?: string): "primary" | "success" | "warning" | "neutral" | "danger" {
  switch (stage) {
    case "DEAL":
    case "SUBSCRIBED":
      return "success";
    case "NEGOTIATING":
    case "QUOTED":
      return "warning";
    case "LOST":
      return "neutral";
    default:
      return "primary";
  }
}

function formatBudget(min?: number, max?: number): string {
  const fmt = (v: number) => {
    if (v >= 10000) {
      const wan = v / 10000;
      return `${Number.isInteger(wan) ? wan : wan.toFixed(1)}万`;
    }
    return `¥${v.toLocaleString("zh-CN")}`;
  };
  if (min != null && max != null) return `${fmt(min)} ~ ${fmt(max)}`;
  if (min != null) return `${fmt(min)}起`;
  if (max != null) return `${fmt(max)}以内`;
  return "预算待确认";
}

import { invalidateReDomain, RE_QUERY_KEYS } from "../reQueryCache";

const EMPTY_LEDGER: ReLeadDispatchLedgerResponse = {
  totalDispatched: 0,
  todayDispatched: 0,
  uncontactedCount: 0,
  activeFollowingCount: 0,
  overdueCount: 0,
  dealCount: 0,
  lostCount: 0,
  items: []
};

export function LeadDispatchCenter() {
  const qc = useQueryClient();
  const cachedLedger = qc.getQueryData<ReLeadDispatchLedgerResponse>(RE_QUERY_KEYS.dispatchLedger());
  const [loading, setLoading] = useState(!cachedLedger);
  const [ledger, setLedger] = useState<ReLeadDispatchLedgerResponse>(() => cachedLedger ?? EMPTY_LEDGER);
  const [targets, setTargets] = useState<ReSubtreePeerOption[]>([]);

  const [statusTab, setStatusTab] = useState<StatusTab>("ALL");
  const [keyword, setKeyword] = useState("");
  const [filterOwnerId, setFilterOwnerId] = useState<number | undefined>();
  const [filterChannel, setFilterChannel] = useState("");

  // 下发弹窗
  const [dispatchVisible, setDispatchVisible] = useState(false);
  const [dispatchSaving, setDispatchSaving] = useState(false);
  const [dispatchForm, setDispatchForm] = useState({
    targetUserId: undefined as number | undefined,
    customerSalutation: "",
    customerMobile: "",
    originalSource: "公司资源下发",
    title: "",
    budgetMinWan: "",
    budgetMaxWan: "",
    nextAction: "24小时内首次联系确认客户购房意向",
    dispatchNote: ""
  });

  // 改派弹窗
  const [reassignVisible, setReassignVisible] = useState(false);
  const [reassignSaving, setReassignSaving] = useState(false);
  const [reassignRow, setReassignRow] = useState<ReLeadDispatchRow | null>(null);
  const [reassignForm, setReassignForm] = useState({
    targetUserId: undefined as number | undefined,
    reason: ""
  });

  // 催办弹窗
  const [nudgeRow, setNudgeRow] = useState<ReLeadDispatchRow | null>(null);
  const [nudgeLoading, setNudgeLoading] = useState(false);

  // 进度详情抽屉
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [activeRow, setActiveRow] = useState<ReLeadDispatchRow | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyList, setHistoryList] = useState<ReLeadDispatchHistoryItem[]>([]);

  const channelOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of ledger.items) {
      if (item.sourceChannel) set.add(item.sourceChannel);
    }
    return Array.from(set);
  }, [ledger.items]);

  const filteredItems = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return ledger.items.filter((row) => {
      if (statusTab === "UNCONTACTED" && !(row.followUpCount === 0 && row.stage === "NEW")) return false;
      if (
        statusTab === "FOLLOWING" &&
        (["DEAL", "LOST"].includes(row.stage) || (row.followUpCount === 0 && row.stage === "NEW"))
      ) {
        return false;
      }
      if (statusTab === "OVERDUE" && !row.overdue) return false;
      if (statusTab === "DEAL" && row.stage !== "DEAL") return false;
      if (statusTab === "LOST" && row.stage !== "LOST") return false;
      if (filterOwnerId && row.ownerUserId !== filterOwnerId) return false;
      if (filterChannel && row.sourceChannel !== filterChannel) return false;
      if (kw) {
        const hay =
          `${row.title} ${row.ownerUserName} ${row.dispatcherUserName} ${row.sourceChannel} ${row.ownerDeptName}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [ledger.items, statusTab, filterOwnerId, filterChannel, keyword]);

  const {
    page: dispatchPage,
    setPage: setDispatchPage,
    size: dispatchSize,
    setSize: setDispatchSize,
    total: dispatchTotal,
    pagedRows: pagedDispatchItems
  } = useClientPagination(filteredItems, 20);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ledgerRes, targetRes] = await Promise.all([
        getReLeadDispatchLedger(),
        targets.length ? Promise.resolve(targets) : listReLeadDispatchTargets()
      ]);
      setLedger(ledgerRes);
      qc.setQueryData(RE_QUERY_KEYS.dispatchLedger(), ledgerRes);
      setTargets(targetRes);
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "加载客资管理台账失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const openDispatchDialog = () => {
    setDispatchForm({
      targetUserId: undefined,
      customerSalutation: "",
      customerMobile: "",
      originalSource: "公司资源下发",
      title: "",
      budgetMinWan: "",
      budgetMaxWan: "",
      nextAction: "24小时内首次联系确认客户购房意向",
      dispatchNote: ""
    });
    setDispatchVisible(true);
  };

  const submitDispatch = async () => {
    if (!dispatchForm.targetUserId) {
      toast.warning("请选择接收客户资源的销售人员");
      return;
    }
    if (!dispatchForm.customerSalutation.trim()) {
      toast.warning("请输入客户称呼");
      return;
    }
    setDispatchSaving(true);
    try {
      const minWan = dispatchForm.budgetMinWan.trim() ? Number(dispatchForm.budgetMinWan) : undefined;
      const maxWan = dispatchForm.budgetMaxWan.trim() ? Number(dispatchForm.budgetMaxWan) : undefined;
      const receipt = await dispatchReCompanyLead({
        targetUserId: dispatchForm.targetUserId,
        customerSalutation: dispatchForm.customerSalutation.trim(),
        customerMobile: dispatchForm.customerMobile.trim() || undefined,
        title: dispatchForm.title.trim() || undefined,
        originalSource: dispatchForm.originalSource.trim() || "公司资源下发",
        budgetMin: minWan != null && !Number.isNaN(minWan) ? Math.round(minWan * 10000) : undefined,
        budgetMax: maxWan != null && !Number.isNaN(maxWan) ? Math.round(maxWan * 10000) : undefined,
        nextAction: dispatchForm.nextAction.trim() || undefined,
        dispatchNote: dispatchForm.dispatchNote.trim() || undefined
      });
      toast.success(receipt.message || "下发成功");
      setDispatchVisible(false);
      void invalidateReDomain(
        qc,
        receipt.opportunityId
          ? ["dispatch", "opportunities", { opportunityDetail: receipt.opportunityId }]
          : ["dispatch", "opportunities"]
      );
      await loadAll();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "下发失败，请稍后重试"));
    } finally {
      setDispatchSaving(false);
    }
  };

  const openReassignDialog = (row: ReLeadDispatchRow) => {
    setReassignRow(row);
    setReassignForm({ targetUserId: undefined, reason: "" });
    setReassignVisible(true);
  };

  const submitReassign = async () => {
    if (!reassignRow || !reassignForm.targetUserId) {
      toast.warning("请选择新接收销售人员");
      return;
    }
    setReassignSaving(true);
    try {
      const receipt = await reassignReDispatchedLead(reassignRow.opportunityId, {
        targetUserId: reassignForm.targetUserId,
        reason: reassignForm.reason.trim() || "客资管理改派跟进"
      });
      toast.success(receipt.message || "改派成功");
      setReassignVisible(false);
      void invalidateReDomain(qc, [
        "dispatch",
        "opportunities",
        { opportunityDetail: reassignRow.opportunityId }
      ]);
      await loadAll();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "改派失败"));
    } finally {
      setReassignSaving(false);
    }
  };

  const openProgressDrawer = async (row: ReLeadDispatchRow) => {
    setActiveRow(row);
    setDrawerVisible(true);
    setHistoryLoading(true);
    try {
      setHistoryList(await listReLeadDispatchHistory(row.opportunityId));
    } catch {
      setHistoryList([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const pills: Array<{ key: StatusTab; label: string; count: number; danger?: boolean }> = [
    { key: "ALL", label: "全部", count: ledger.totalDispatched },
    { key: "UNCONTACTED", label: "待首联", count: ledger.uncontactedCount },
    { key: "FOLLOWING", label: "跟进中", count: ledger.activeFollowingCount },
    { key: "OVERDUE", label: "已逾期", count: ledger.overdueCount, danger: true },
    { key: "DEAL", label: "已签约", count: ledger.dealCount }
  ];

  return (
    <section className="flex flex-col gap-3.5">
      {/* 顶部栏 */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-xl font-bold text-fg">客资管理</h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" loading={loading} onClick={() => void loadAll()}>
            刷新台账
          </Button>
          <Button variant="primary" size="sm" onClick={openDispatchDialog}>
            + 下发客户资源
          </Button>
        </div>
      </header>

      {/* 筛选与追踪台账 */}
      <SurfaceCard padding="md">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {pills.map((p) => {
              const active = statusTab === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setStatusTab(p.key)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition-colors",
                    active
                      ? p.danger
                        ? "border-red-600 bg-red-600 text-white"
                        : "border-blue-600 bg-blue-600 text-white"
                      : "border-line bg-surface-subtle text-fg-secondary hover:border-line-strong"
                  )}
                >
                  <span>{p.label}</span>
                  <span className="tabular-nums opacity-90">{p.count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-[200px]">
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索需求/接收销售/下发人"
                className="h-8 text-xs"
              />
            </div>
            <div className="w-[155px]">
              <Select
                size="sm"
                value={filterOwnerId ? String(filterOwnerId) : "__ALL__"}
                onValueChange={(v) => setFilterOwnerId(v === "__ALL__" ? undefined : Number(v))}
                placeholder="按接收销售筛选"
                options={[
                  { value: "__ALL__", label: "全部接收销售" },
                  ...targets.map((u) => ({ value: String(u.userId), label: u.userName }))
                ]}
              />
            </div>
            <div className="w-[145px]">
              <Select
                size="sm"
                value={filterChannel || "__ALL__"}
                onValueChange={(v) => setFilterChannel(v === "__ALL__" ? "" : v)}
                placeholder="按来源渠道"
                options={[
                  { value: "__ALL__", label: "全部来源渠道" },
                  ...channelOptions.map((ch) => ({ value: ch, label: ch }))
                ]}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                <th className="min-w-[185px] whitespace-nowrap px-3 py-2.5 font-medium">客户与来源</th>
                <th className="w-[130px] whitespace-nowrap px-3 py-2.5 font-medium">接收销售</th>
                <th className="w-[140px] whitespace-nowrap px-3 py-2.5 font-medium">下发人与时间</th>
                <th className="min-w-[185px] whitespace-nowrap px-3 py-2.5 font-medium">当前进度</th>
                <th className="min-w-[155px] whitespace-nowrap px-3 py-2.5 font-medium">下一步计划</th>
                <th className="w-[142px] whitespace-nowrap px-3 py-2.5 text-center font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && pagedDispatchItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="sb-delayed-loading py-10 text-center text-fg-muted">
                    正在加载客资下发台账…
                  </td>
                </tr>
              ) : pagedDispatchItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-fg-muted">
                    暂无符合条件的下发客资记录
                  </td>
                </tr>
              ) : (
                pagedDispatchItems.map((row) => (
                  <tr
                    key={row.opportunityId}
                    onClick={() => void openProgressDrawer(row)}
                    className="cursor-pointer border-b border-line-subtle last:border-b-0 hover:bg-surface-hover/50"
                  >
                    <td className="px-3 py-2.5">
                      <div className="mb-1 text-[13.5px] font-semibold text-fg">{row.title}</div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone="primary">{row.sourceChannel || "公司资源下发"}</StatusBadge>
                        <span className="font-semibold tabular-nums text-fg-secondary whitespace-nowrap">
                          {formatBudget(row.budgetMin, row.budgetMax)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-fg">
                        <strong>{row.ownerUserName}</strong>
                        {row.reassignCount > 0 && <StatusBadge tone="warning">改派×{row.reassignCount}</StatusBadge>}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-fg-muted">{row.ownerDeptName || "未分配部门"}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-fg">{row.dispatcherUserName}</div>
                      <div className="mt-0.5 text-[11.5px] tabular-nums text-fg-muted">
                        {row.dispatchedAt ? String(row.dispatchedAt).replace("T", " ").slice(0, 16) : "-"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="mb-1 flex items-center gap-2">
                        <StatusBadge tone={stageTone(row.stage)}>{stageLabel(row.stage)}</StatusBadge>
                        <span className="text-fg-secondary tabular-nums">
                          跟进{row.followUpCount} · 带看{row.visitCount}
                        </span>
                      </div>
                      {row.followUpCount === 0 ? (
                        <div className="font-medium text-amber-600">尚未首次联系</div>
                      ) : (
                        <div
                          className="max-w-[240px] truncate text-fg-secondary"
                          title={row.lastFollowUpSummary}
                        >
                          {row.lastFollowUpSummary || "已录入跟进记录"}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="mb-0.5 text-[13px] text-fg">{row.nextAction || "待安排计划"}</div>
                      {row.nextActionDueAt && (
                        <div className="flex items-center gap-1.5 text-[11.5px] tabular-nums text-fg-muted">
                          {row.overdue && <StatusBadge tone="danger">已逾期</StatusBadge>}
                          <span>{String(row.nextActionDueAt).replace("T", " ").slice(5, 16)}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-2">
                        <Button size="xs" variant="link" onClick={() => void openProgressDrawer(row)}>
                          详情
                        </Button>
                        <Button
                          size="xs"
                          variant="link"
                          className="text-amber-600"
                          onClick={() => setNudgeRow(row)}
                        >
                          催办
                        </Button>
                        <Button
                          size="xs"
                          variant="link"
                          className="text-emerald-600"
                          onClick={() => openReassignDialog(row)}
                        >
                          改派
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <ReTablePager
          page={dispatchPage}
          size={dispatchSize}
          total={dispatchTotal}
          onPageChange={setDispatchPage}
          onSizeChange={setDispatchSize}
        />
      </SurfaceCard>

      {/* 下发客户资源弹窗 */}
      <ModalDialog
        open={dispatchVisible}
        onOpenChange={setDispatchVisible}
        title="下发公司客户资源"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setDispatchVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={dispatchSaving} onClick={() => void submitDispatch()}>
              确认下发资源
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">接收销售人员 *</label>
            <Select
              value={dispatchForm.targetUserId ? String(dispatchForm.targetUserId) : "__NONE__"}
              onValueChange={(v) =>
                setDispatchForm({ ...dispatchForm, targetUserId: v === "__NONE__" ? undefined : Number(v) })
              }
              placeholder="请选择接收该客户资源的置业顾问/销售人员"
              options={[
                { value: "__NONE__", label: "请选择接收销售人员" },
                ...targets.map((u) => ({
                  value: String(u.userId),
                  label: `${u.userName}${u.deptName ? " · " + u.deptName : ""}`
                }))
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">客户称呼 *</label>
              <Input
                value={dispatchForm.customerSalutation}
                onChange={(e) => setDispatchForm({ ...dispatchForm, customerSalutation: e.target.value })}
                placeholder="如：王先生 / 李女士"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">联系电话</label>
              <Input
                value={dispatchForm.customerMobile}
                onChange={(e) => setDispatchForm({ ...dispatchForm, customerMobile: e.target.value })}
                placeholder="选填，便于销售首次回访"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">资源来源渠道</label>
              <Input
                list="ld-channel-presets"
                value={dispatchForm.originalSource}
                onChange={(e) => setDispatchForm({ ...dispatchForm, originalSource: e.target.value })}
                placeholder="选择或自定义渠道"
              />
              <datalist id="ld-channel-presets">
                {LEAD_DISPATCH_CHANNELS.map((ch) => (
                  <option key={ch} value={ch} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block font-medium text-fg-secondary">预算区间（万元）</label>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min={0}
                  value={dispatchForm.budgetMinWan}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, budgetMinWan: e.target.value })}
                  placeholder="最低"
                />
                <span className="text-fg-muted">~</span>
                <Input
                  type="number"
                  min={0}
                  value={dispatchForm.budgetMaxWan}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, budgetMaxWan: e.target.value })}
                  placeholder="最高"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">购房需求简述</label>
            <Input
              value={dispatchForm.title}
              onChange={(e) => setDispatchForm({ ...dispatchForm, title: e.target.value })}
              placeholder="如：海淀改善三居（留空将自动按客户称呼生成）"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">首次跟进要求</label>
            <Input
              value={dispatchForm.nextAction}
              onChange={(e) => setDispatchForm({ ...dispatchForm, nextAction: e.target.value })}
              placeholder="如：24小时内首次联系确认客户购房意向"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-fg-secondary">下发备注说明</label>
            <Textarea
              rows={2}
              value={dispatchForm.dispatchNote}
              onChange={(e) => setDispatchForm({ ...dispatchForm, dispatchNote: e.target.value })}
              placeholder="选填，记录客户背景或特别交代事项"
            />
          </div>
        </div>
      </ModalDialog>

      {/* 改派弹窗 */}
      <ModalDialog
        open={reassignVisible}
        onOpenChange={setReassignVisible}
        title="改派公司客户资源"
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" onClick={() => setReassignVisible(false)}>
              取消
            </Button>
            <Button variant="primary" loading={reassignSaving} onClick={() => void submitReassign()}>
              确认改派
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          {reassignRow && (
            <div className="rounded-lg border border-line bg-surface-subtle px-3 py-2.5">
              <strong className="text-[13px] text-fg">{reassignRow.title}</strong>
              <div className="mt-0.5 text-fg-muted">
                当前负责销售：{reassignRow.ownerUserName}（{reassignRow.ownerDeptName}）
              </div>
            </div>
          )}
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">改派给新的销售人员 *</label>
            <Select
              value={reassignForm.targetUserId ? String(reassignForm.targetUserId) : "__NONE__"}
              onValueChange={(v) =>
                setReassignForm({ ...reassignForm, targetUserId: v === "__NONE__" ? undefined : Number(v) })
              }
              placeholder="请选择新接收人"
              options={[
                { value: "__NONE__", label: "请选择新接收人" },
                ...targets.map((u) => ({
                  value: String(u.userId),
                  label: `${u.userName}${u.deptName ? " · " + u.deptName : ""}`,
                  disabled: u.userId === reassignRow?.ownerUserId
                }))
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-fg-secondary">改派原因</label>
            <Textarea
              rows={2}
              value={reassignForm.reason}
              onChange={(e) => setReassignForm({ ...reassignForm, reason: e.target.value })}
              placeholder="如：原销售超期未首联，改派给值班顾问跟进"
            />
          </div>
        </div>
      </ModalDialog>

      {/* 催办跟进弹窗 */}
      <PromptModal
        open={Boolean(nudgeRow)}
        onOpenChange={(o) => !o && setNudgeRow(null)}
        title="催办跟进"
        description={nudgeRow ? `将向「${nudgeRow.ownerUserName}」推送实时业务催办提醒：` : undefined}
        defaultValue={
          nudgeRow?.followUpCount === 0
            ? "该下发客资尚未首次联系，请尽快回访并录入跟进记录"
            : "请及时更新该下发客资的最新跟进进展"
        }
        inputType="textarea"
        confirmLabel="立即发送催办"
        loading={nudgeLoading}
        onConfirm={async (val) => {
          if (!nudgeRow) return;
          setNudgeLoading(true);
          try {
            const receipt = await nudgeReDispatchedLead(nudgeRow.opportunityId, val);
            toast.success(receipt.message || "已发送催办提醒");
            setNudgeRow(null);
          } catch (e) {
            toast.error(extractApiErrorMessage(e, "发送催办失败"));
          } finally {
            setNudgeLoading(false);
          }
        }}
      />

      {/* 客资全链路进度抽屉 */}
      <WorkspaceDrawer
        open={drawerVisible}
        onOpenChange={setDrawerVisible}
        width="580px"
        title={activeRow ? `客资进度 · ${activeRow.title}` : "客资进度详情"}
      >
        {activeRow && (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-line bg-surface-subtle p-3.5">
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-2.5 text-[13px]">
                <div>
                  <span className="block text-xs text-fg-muted">当前负责</span>
                  <strong>
                    {activeRow.ownerUserName} · {activeRow.ownerDeptName}
                  </strong>
                </div>
                <div>
                  <span className="block text-xs text-fg-muted">下发人</span>
                  <strong>{activeRow.dispatcherUserName}</strong>
                </div>
                <div>
                  <span className="block text-xs text-fg-muted">下发时间</span>
                  <strong className="tabular-nums">{activeRow.dispatchedAt || "-"}</strong>
                </div>
                <div>
                  <span className="block text-xs text-fg-muted">来源渠道</span>
                  <strong>{activeRow.sourceChannel}</strong>
                </div>
                <div>
                  <span className="block text-xs text-fg-muted">预算区间</span>
                  <strong className="tabular-nums">{formatBudget(activeRow.budgetMin, activeRow.budgetMax)}</strong>
                </div>
                <div>
                  <span className="block text-xs text-fg-muted">当前阶段</span>
                  <StatusBadge tone={stageTone(activeRow.stage)}>{stageLabel(activeRow.stage)}</StatusBadge>
                </div>
              </div>
              <div className="mt-3 flex gap-2 border-t border-line pt-2.5">
                <Button size="xs" variant="outline" onClick={() => setNudgeRow(activeRow)}>
                  立即催办销售
                </Button>
                <Button size="xs" variant="soft" onClick={() => openReassignDialog(activeRow)}>
                  改派其他销售
                </Button>
              </div>
            </div>

            <div>
              <h4 className="mb-2.5 text-sm font-semibold text-fg">下发与改派流转记录</h4>
              {historyLoading && !historyList.length ? (
                <div className="sb-delayed-loading py-6 text-center text-xs text-fg-muted">正在加载流转记录…</div>
              ) : !historyList.length ? (
                <EmptyState title="暂无流转流水记录" className="py-6" />
              ) : (
                <div className="flex flex-col gap-3 border-l-2 border-line pl-4">
                  {historyList.map((h) => (
                    <div key={h.id} className="relative text-xs">
                      <span
                        className={cn(
                          "absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-surface",
                          h.dispatchType === "REASSIGN" ? "bg-amber-500" : "bg-blue-600"
                        )}
                      />
                      <div className="mb-1 text-[11px] tabular-nums text-fg-muted">{h.dispatchedAt}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-fg">
                        <StatusBadge tone={h.dispatchType === "REASSIGN" ? "warning" : "primary"}>
                          {h.dispatchType === "REASSIGN" ? "改派" : "首次下发"}
                        </StatusBadge>
                        <strong>{h.dispatcherUserName}</strong>
                        <span>派给</span>
                        <strong>{h.targetUserName}</strong>
                        <span className="text-fg-muted">（{h.targetDeptName}）</span>
                      </div>
                      {h.dispatchNote && <div className="mt-1 text-fg-secondary">说明：{h.dispatchNote}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2.5 text-sm font-semibold text-fg">
                销售跟进记录（{activeRow.followUpCount} 条）
              </h4>
              <ReFollowUpHistory opportunityId={activeRow.opportunityId} revision={activeRow.followUpCount} />
            </div>
          </div>
        )}
      </WorkspaceDrawer>
    </section>
  );
}

export default LeadDispatchCenter;
