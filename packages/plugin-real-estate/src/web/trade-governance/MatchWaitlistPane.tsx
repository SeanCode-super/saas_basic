import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import {
  closeReHomePlan,
  createReHomePlan,
  listReHomePlans,
  listReProjectUnits,
  listReReplacementHolds,
  requestReUnitHold,
  type ReHomePlanRow,
  type ReUnitRow
} from "../../api";
import {
  DataTableShell,
  PromptModal,
  SENTINEL_NONE,
  TD_CLS,
  TH_CLS,
  errMsg,
  useTradeGovernanceStore
} from "./_shared";

const CERTAINTY_LABELS: Record<string, { text: string; tone: "success" | "warning" | "neutral" }> = {
  CONFIRMED: { text: "合同确定", tone: "success" },
  ESTIMATED: { text: "客户预计", tone: "warning" },
  UNKNOWN: { text: "暂未确定", tone: "neutral" }
};

export interface MatchWaitlistPaneProps {
  opportunityId?: number;
  onGoQuote?: (oppId?: number, projectId?: number, unitId?: number) => void;
  onScheduleVisit?: (oppId: number, projectCode?: string, unitLabel?: string) => void;
  onOpenCustomer?: (oppId: number) => void;
}

export function MatchWaitlistPane({
  opportunityId,
  onGoQuote,
  onScheduleVisit,
  onOpenCustomer
}: MatchWaitlistPaneProps) {
  const opportunities = useTradeGovernanceStore((s) => s.opportunities);
  const projects = useTradeGovernanceStore((s) => s.projects);
  const selectedOpportunityId = useTradeGovernanceStore((s) => s.selectedOpportunityId);
  const ensureOpportunities = useTradeGovernanceStore((s) => s.ensureOpportunities);
  const ensureProjects = useTradeGovernanceStore((s) => s.ensureProjects);

  const [activeTab, setActiveTab] = useState<"REPLACEMENT" | "WAITLIST">("REPLACEMENT");
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<ReHomePlanRow[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [holds, setHolds] = useState<Array<{ id: number; label: string; deadline: string }>>([]);
  const [projectUnits, setProjectUnits] = useState<ReUnitRow[]>([]);

  const [formOppId, setFormOppId] = useState<number | undefined>(undefined);
  const [formKind, setFormKind] = useState<"REPLACEMENT" | "WAITLIST">("REPLACEMENT");
  const [formTitle, setFormTitle] = useState("");
  const [formDueDate, setFormDueDate] = useState("");
  const [formCertainty, setFormCertainty] = useState<"CONFIRMED" | "ESTIMATED" | "UNKNOWN">("ESTIMATED");
  const [formOldFundsDate, setFormOldFundsDate] = useState("");
  const [formHoldId, setFormHoldId] = useState<number | undefined>(undefined);
  const [formEvidence, setFormEvidence] = useState("");
  const [formTargetProjectId, setFormTargetProjectId] = useState<number | undefined>(undefined);
  const [formTargetUnitId, setFormTargetUnitId] = useState<number | undefined>(undefined);

  const [closePrompt, setClosePrompt] = useState<{ row: ReHomePlanRow; result: "COMPLETED" | "WITHDRAWN" } | null>(
    null
  );
  const [closing, setClosing] = useState(false);

  const replacementRows = useMemo(() => rows.filter((r) => r.kind === "REPLACEMENT"), [rows]);
  const waitlistRows = useMemo(() => rows.filter((r) => r.kind === "WAITLIST"), [rows]);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([ensureOpportunities(), ensureProjects()]);
      const list = await listReHomePlans(1, 100);
      setRows(list);
    } catch (e) {
      toast.error(errMsg(e, "读取候补与置换计划失败"));
    } finally {
      setLoading(false);
    }
  }, [ensureOpportunities, ensureProjects]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (dialogVisible && formOppId && formKind === "REPLACEMENT") {
      void listReReplacementHolds(formOppId)
        .then(setHolds)
        .catch(() => setHolds([]));
    }
  }, [dialogVisible, formOppId, formKind]);

  useEffect(() => {
    setFormTargetUnitId(undefined);
    if (formTargetProjectId) {
      void listReProjectUnits(formTargetProjectId)
        .then(setProjectUnits)
        .catch(() => setProjectUnits([]));
    } else {
      setProjectUnits([]);
    }
  }, [formTargetProjectId]);

  const openCreate = (kind: "REPLACEMENT" | "WAITLIST") => {
    const oppId = opportunityId || selectedOpportunityId;
    setFormKind(kind);
    setFormOppId(oppId);
    setFormTitle("");
    setFormDueDate(new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10));
    setFormCertainty("ESTIMATED");
    setFormOldFundsDate("");
    setFormHoldId(undefined);
    setFormEvidence("");
    setFormTargetProjectId(undefined);
    setFormTargetUnitId(undefined);
    setDialogVisible(true);
  };

  const submitPlan = async () => {
    if (!formOppId || !formTitle.trim() || !formDueDate) {
      toast.warning("请选择客户、填写计划名称和目标节点日期");
      return;
    }
    if (formKind === "REPLACEMENT" && formCertainty !== "UNKNOWN" && (!formOldFundsDate || !formEvidence.trim())) {
      toast.warning("置换计划需填写旧房款到账日期及核对依据（若未定请选「暂未确定」）");
      return;
    }
    setSaving(true);
    try {
      const unit = projectUnits.find((u) => u.id === formTargetUnitId);
      await createReHomePlan({
        opportunityId: formOppId,
        kind: formKind,
        title: formTitle.trim(),
        dueDate: formDueDate,
        fundsDateCertainty: formCertainty,
        oldHomeFundsDate: formKind === "REPLACEMENT" && formCertainty !== "UNKNOWN" ? formOldFundsDate : undefined,
        holdRequestId: formHoldId,
        timelineEvidence: formEvidence.trim() || undefined,
        targetProjectId: formTargetProjectId,
        targetUnitId: formTargetUnitId,
        targetUnitLabel: unit?.unitLabel || undefined
      });
      toast.success(formKind === "REPLACEMENT" ? "置换资金倒排已登记" : "候补登记已提交（不占销控库存）");
      setDialogVisible(false);
      await loadPlans();
    } catch (e) {
      toast.error(errMsg(e, "登记失败"));
    } finally {
      setSaving(false);
    }
  };

  const confirmClosePlan = async (note: string) => {
    if (!closePrompt) return;
    setClosing(true);
    try {
      await closeReHomePlan(closePrompt.row.id, closePrompt.result, note);
      toast.success(closePrompt.result === "COMPLETED" ? "计划已完成" : "计划已撤回");
      setClosePrompt(null);
      await loadPlans();
    } catch (e) {
      toast.error(errMsg(e, "提交失败"));
    } finally {
      setClosing(false);
    }
  };

  const handleQuickLock = async (row: ReHomePlanRow) => {
    if (!row.targetUnitId) return;
    try {
      await requestReUnitHold({ unitId: row.targetUnitId, opportunityId: row.opportunityId });
      toast.success(`已为 ${row.targetUnitLabel || `房源 #${row.targetUnitId}`} 发起锁房申请`);
      await loadPlans();
    } catch (e) {
      toast.error(errMsg(e, "锁房申请失败"));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={activeTab}
          size="sm"
          onChange={setActiveTab}
          options={[
            { value: "REPLACEMENT", label: "置换资金倒排", badge: replacementRows.length },
            { value: "WAITLIST", label: "房源候补池（不占库存）", badge: waitlistRows.length }
          ]}
        />
        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={() => openCreate(activeTab)}>
            {activeTab === "REPLACEMENT" ? "登记置换资金倒排" : "登记房源候补"}
          </Button>
          <Button variant="outline" size="sm" loading={loading} onClick={() => void loadPlans()}>
            {activeTab === "REPLACEMENT" ? "刷新" : "刷新房态"}
          </Button>
        </div>
      </div>

      {activeTab === "REPLACEMENT" ? (
        <SurfaceCard padding="sm">
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>客户</th>
                <th className={TH_CLS}>置换事项</th>
                <th className={TH_CLS}>旧房款到账日 / 确定度</th>
                <th className={TH_CLS}>锁房到期 / 节点</th>
                <th className={TH_CLS}>资金时间差预警</th>
                <th className={TH_CLS}>核对依据</th>
                <th className={TH_CLS}>状态与处置</th>
              </tr>
            </thead>
            <tbody>
              {!replacementRows.length ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-fg-muted">
                    暂无置换资金倒排记录
                  </td>
                </tr>
              ) : (
                replacementRows.map((row) => {
                  const cert = CERTAINTY_LABELS[row.certainty || "ESTIMATED"] || CERTAINTY_LABELS.ESTIMATED;
                  return (
                    <tr key={row.id} className="hover:bg-surface-hover/50">
                      <td className={TD_CLS}>
                        <Button variant="link" size="xs" onClick={() => onOpenCustomer?.(row.opportunityId)}>
                          {row.opportunity}
                        </Button>
                      </td>
                      <td className={TD_CLS}>{row.title}</td>
                      <td className={TD_CLS}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{row.fundsDate || "日期未知"}</span>
                          <StatusBadge tone={cert.tone}>{cert.text}</StatusBadge>
                        </div>
                      </td>
                      <td className={TD_CLS}>{row.deadline || row.due || "-"}</td>
                      <td className={TD_CLS}>
                        {row.gapDays != null && row.gapDays > 0 ? (
                          <StatusBadge tone="danger">缺口 {row.gapDays} 天（需处置）</StatusBadge>
                        ) : row.gapDays != null ? (
                          <StatusBadge tone="success">宽裕 {Math.abs(row.gapDays)} 天</StatusBadge>
                        ) : (
                          <StatusBadge tone="neutral">待核定日期</StatusBadge>
                        )}
                      </td>
                      <td className={TD_CLS}>{row.evidence || "-"}</td>
                      <td className={TD_CLS}>
                        {row.status === "OPEN" ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button variant="link" size="xs" onClick={() => onScheduleVisit?.(row.opportunityId)}>
                              改约/沟通
                            </Button>
                            <Button
                              variant="link"
                              size="xs"
                              onClick={() => setClosePrompt({ row, result: "COMPLETED" })}
                            >
                              已完成
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => setClosePrompt({ row, result: "WITHDRAWN" })}
                            >
                              撤回
                            </Button>
                          </div>
                        ) : (
                          <StatusBadge tone="neutral">{row.status === "COMPLETED" ? "已完成" : "已撤回"}</StatusBadge>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      ) : (
        <SurfaceCard padding="sm">
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>客户</th>
                <th className={TH_CLS}>候补诉求 / 备选说明</th>
                <th className={TH_CLS}>目标房源与实时状态</th>
                <th className={TH_CLS}>跟进截止日</th>
                <th className={TH_CLS}>操作</th>
              </tr>
            </thead>
            <tbody>
              {!waitlistRows.length ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-fg-muted">
                    暂无房源候补记录
                  </td>
                </tr>
              ) : (
                waitlistRows.map((row) => (
                  <tr key={row.id} className="hover:bg-surface-hover/50">
                    <td className={TD_CLS}>
                      <Button variant="link" size="xs" onClick={() => onOpenCustomer?.(row.opportunityId)}>
                        {row.opportunity}
                      </Button>
                    </td>
                    <td className={TD_CLS}>{row.title}</td>
                    <td className={TD_CLS}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.targetUnitLabel || "按意向条件候补"}</span>
                        {row.targetUnitStatus === "AVAILABLE" || row.targetUnitStatus === "FOR_SALE" ? (
                          <StatusBadge tone="success">已释出可售</StatusBadge>
                        ) : row.targetUnitStatus ? (
                          <StatusBadge tone="neutral">{row.targetUnitStatus}</StatusBadge>
                        ) : null}
                      </div>
                    </td>
                    <td className={TD_CLS}>{row.due || "-"}</td>
                    <td className={TD_CLS}>
                      {row.status === "OPEN" ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.targetUnitId &&
                            (row.targetUnitStatus === "AVAILABLE" || row.targetUnitStatus === "FOR_SALE") && (
                              <Button variant="soft" size="xs" onClick={() => void handleQuickLock(row)}>
                                一键转锁房
                              </Button>
                            )}
                          {row.targetUnitId && row.targetProjectId && (
                            <Button
                              variant="link"
                              size="xs"
                              onClick={() => onGoQuote?.(row.opportunityId, row.targetProjectId, row.targetUnitId)}
                            >
                              去报价
                            </Button>
                          )}
                          <Button
                            variant="link"
                            size="xs"
                            onClick={() => setClosePrompt({ row, result: "COMPLETED" })}
                          >
                            已完成
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => setClosePrompt({ row, result: "WITHDRAWN" })}
                          >
                            撤回
                          </Button>
                        </div>
                      ) : (
                        <StatusBadge tone="neutral">{row.status === "COMPLETED" ? "已完成" : "已撤回"}</StatusBadge>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      )}

      {/* 新建候补 / 置换弹窗 */}
      <ModalDialog
        open={dialogVisible}
        onOpenChange={setDialogVisible}
        title={formKind === "REPLACEMENT" ? "登记置换资金倒排" : "登记房源候补（不占库存）"}
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={saving} onClick={() => void submitPlan()}>
              确认登记
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">
              选择客户 <span className="text-danger">*</span>
            </span>
            <Select
              size="sm"
              value={formOppId ? String(formOppId) : SENTINEL_NONE}
              onValueChange={(v) => setFormOppId(v === SENTINEL_NONE ? undefined : Number(v))}
              options={[
                { value: SENTINEL_NONE, label: "请选择客户" },
                ...opportunities.map((o) => ({
                  value: String(o.id),
                  label: `${o.title} (${o.opportunityCode})`
                }))
              ]}
            />
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">
              计划名称 <span className="text-danger">*</span>
            </span>
            <Input
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder={formKind === "REPLACEMENT" ? "如：卖旧买新资金衔接" : "如：候补17栋三房释出"}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">
              跟进 / 目标签约节点 <span className="text-danger">*</span>
            </span>
            <Input type="date" value={formDueDate} onChange={(e) => setFormDueDate(e.target.value)} />
          </label>

          {formKind === "REPLACEMENT" ? (
            <>
              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">旧房款到账日期确定度</span>
                <SegmentedTabs
                  size="sm"
                  value={formCertainty}
                  onChange={setFormCertainty}
                  options={[
                    { value: "CONFIRMED", label: "合同确定" },
                    { value: "ESTIMATED", label: "客户预计" },
                    { value: "UNKNOWN", label: "暂未确定" }
                  ]}
                />
              </div>

              {formCertainty !== "UNKNOWN" && (
                <label className="flex flex-col gap-1">
                  <span className="font-medium text-fg-secondary">
                    旧房款到账日 <span className="text-danger">*</span>
                  </span>
                  <Input type="date" value={formOldFundsDate} onChange={(e) => setFormOldFundsDate(e.target.value)} />
                </label>
              )}

              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">关联已生效锁房（用于计算时间差）</span>
                <Select
                  size="sm"
                  value={formHoldId ? String(formHoldId) : SENTINEL_NONE}
                  onValueChange={(v) => setFormHoldId(v === SENTINEL_NONE ? undefined : Number(v))}
                  options={[
                    { value: SENTINEL_NONE, label: "可选：选择当前有效锁房" },
                    ...holds.map((h) => ({ value: String(h.id), label: `${h.label}（到期 ${h.deadline}）` }))
                  ]}
                />
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">
                  到账依据 / 风险说明 {formCertainty !== "UNKNOWN" && <span className="text-danger">*</span>}
                </span>
                <Textarea
                  rows={2}
                  value={formEvidence}
                  onChange={(e) => setFormEvidence(e.target.value)}
                  placeholder="如：二手房买方银行批贷函预计18日放款"
                />
              </label>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">候补楼盘（可选）</span>
                <Select
                  size="sm"
                  value={formTargetProjectId ? String(formTargetProjectId) : SENTINEL_NONE}
                  onValueChange={(v) => setFormTargetProjectId(v === SENTINEL_NONE ? undefined : Number(v))}
                  options={[
                    { value: SENTINEL_NONE, label: "不限楼盘" },
                    ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
                  ]}
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">候补具体房号（可选）</span>
                <Select
                  size="sm"
                  value={formTargetUnitId ? String(formTargetUnitId) : SENTINEL_NONE}
                  onValueChange={(v) => setFormTargetUnitId(v === SENTINEL_NONE ? undefined : Number(v))}
                  options={[
                    { value: SENTINEL_NONE, label: "按意向条件候补" },
                    ...projectUnits.map((u) => ({ value: String(u.id), label: `${u.unitLabel} (${u.unitStatus})` }))
                  ]}
                />
              </div>
            </div>
          )}
        </div>
      </ModalDialog>

      <PromptModal
        open={Boolean(closePrompt)}
        onOpenChange={(o) => {
          if (!o) setClosePrompt(null);
        }}
        title={closePrompt?.result === "COMPLETED" ? "标记计划已完成" : "撤回该计划"}
        description={closePrompt?.result === "COMPLETED" ? "请填写完成结果说明" : "请填写撤回原因"}
        placeholder="请输入说明..."
        loading={closing}
        danger={closePrompt?.result === "WITHDRAWN"}
        onConfirm={confirmClosePlan}
      />
    </div>
  );
}
