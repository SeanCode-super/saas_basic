import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  Select,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import {
  createPublicReShare,
  getRePurchaseSituation,
  listReAutoRecommendations,
  listReMatchRejections,
  listReShareGrants,
  matchReAiUnits,
  rejectReMatchedUnit,
  requestReUnitHold,
  restoreReMatchRejection,
  revokeReShareGrant,
  triggerReAutoRecommend,
  type ReAiMatchedUnit,
  type ReMatchRejectionRow,
  type RePurchaseSituation
} from "../../api";
import { formatExactMoney, formatExactMoneyRange } from "../../utils/re-money";
import { PublicShareIssuer, type ShareIssued } from "../../../../../shared/real-estate/public-share";
import {
  familyShareNotes,
  revisitQuestions,
  summarizeShareReactions
} from "../../../../../shared/real-estate/share-feedback";
import { ReMoneyInput } from "./ReMoneyInput";
import { isOpportunityNotFoundError } from "../RePaneRouteContext";
import { MatchNeedsPane } from "./MatchNeedsPane";
import { MatchComparePane } from "./MatchComparePane";
import { MatchWaitlistPane } from "./MatchWaitlistPane";
import {
  DataTableShell,
  ReTablePager,
  SENTINEL_ALL,
  SectionCardHeader,
  TD_CLS,
  TH_CLS,
  errMsg,
  formatEnumLabel,
  useClientPagination,
  useCurrentAuth,
  useReWorkPage,
  useTradeGovernanceStore
} from "./_shared";

function formatMatchNote(text?: string | null): string {
  if (!text) return "";
  return text.replace(/(\d+(?:\.\d+)?)\s*CNY/gi, (_, num: string) => {
    const n = Number(num);
    return Number.isFinite(n) ? formatExactMoney(n) : `${num}元`;
  });
}

type MatchStepKey = "needs" | "recommendations" | "compare" | "shares" | "waitlist";

const STEPS: Array<{ key: MatchStepKey; label: string }> = [
  { key: "needs", label: "客户购房需求" },
  { key: "recommendations", label: "AI 好房推荐" },
  { key: "compare", label: "对比与费用测算" },
  { key: "shares", label: "家庭选房单" },
  { key: "waitlist", label: "候补与置换计划" }
];

const REJECT_REASONS = [
  { value: "PRICE_HIGH", label: "总价偏高 / 超预算" },
  { value: "LAYOUT_UNFIT", label: "户型格局不满意" },
  { value: "FLOOR_LIGHT", label: "楼层 / 采光不合适" },
  { value: "LOCATION_COMMUTE", label: "地段 / 通勤不便" },
  { value: "DELIVERY_TIME", label: "交付时间不匹配" },
  { value: "ADVERSE_CONCERN", label: "介意周边不利因素" }
];

export interface MatchSectionProps {
  initialStep?: MatchStepKey;
  onGoQuote?: (oppId?: number, projectId?: number, unitId?: number) => void;
  onScheduleVisit?: (oppId: number, projectCode?: string, unitLabel?: string, shareId?: number) => void;
  onOpenCustomer?: (oppId: number) => void;
}

export function MatchSection({
  initialStep,
  onGoQuote,
  onScheduleVisit,
  onOpenCustomer
}: MatchSectionProps = {}) {
  const navigate = useNavigate();
  const { user, hasPermission, menus } = useCurrentAuth();
  const { page, handle, pageLabel, searchParams, isActive } = useReWorkPage();

  const opportunities = useTradeGovernanceStore((s) => s.opportunities);
  const projects = useTradeGovernanceStore((s) => s.projects);
  const selectedOpportunityId = useTradeGovernanceStore((s) => s.selectedOpportunityId);
  const setSelectedOpportunityId = useTradeGovernanceStore((s) => s.setSelectedOpportunityId);
  const ensureOpportunities = useTradeGovernanceStore((s) => s.ensureOpportunities);
  const ensureProjects = useTradeGovernanceStore((s) => s.ensureProjects);

  const selectedOpportunity = useMemo(
    () => opportunities.find((o) => o.id === selectedOpportunityId) || null,
    [opportunities, selectedOpportunityId]
  );

  const canTrade = hasPermission("biz_real_estate:trade");
  const canShare = hasPermission("biz_real_estate:query") && (canTrade || hasPermission("biz_real_estate:share"));
  const shareScope = JSON.stringify([user?.tenantId, user?.userId, user?.subjectBindingPublicId, canShare]);

  const [localStep, setLocalStep] = useState<MatchStepKey>(initialStep || "recommendations");
  const activeStep: MatchStepKey = useMemo(() => {
    const p = page as MatchStepKey;
    if (STEPS.some((s) => s.key === p)) return p;
    return localStep;
  }, [page, localStep]);

  const visibleSteps = useMemo(() => {
    const allowedPaths = new Set(
      menus
        .filter((m) => m.appCode === "real_estate" && m.visible && m.menuType === "MENU")
        .map((m) => m.routePath)
    );
    if (!allowedPaths.size) return STEPS;
    const filtered = STEPS.filter((s) => allowedPaths.has(`/apps/real_estate/matching/${s.key}`));
    return filtered.length ? filtered : STEPS.filter((s) => s.key === activeStep);
  }, [menus, activeStep]);

  const goStep = (step: MatchStepKey) => {
    setLocalStep(step);
    if (handle) {
      const qs = selectedOpportunityId ? `?opportunityId=${selectedOpportunityId}` : "";
      navigate(`/apps/real_estate/matching/${step}${qs}`);
    }
  };

  const [loading, setLoading] = useState(false);
  const [situation, setSituation] = useState<RePurchaseSituation | null>(null);
  const [matchResult, setMatchResult] = useState<{
    summary: string;
    disclaimer: string;
    candidates: ReAiMatchedUnit[];
  } | null>(null);
  const [autoRecommendations, setAutoRecommendations] = useState<any[]>([]);
  const [shareGrants, setShareGrants] = useState<any[]>([]);
  const [rejections, setRejections] = useState<ReMatchRejectionRow[]>([]);

  const candPager = useClientPagination(matchResult?.candidates || [], 10);
  const sharePager = useClientPagination(shareGrants, 20);

  const [projectId, setProjectId] = useState<number | undefined>(undefined);
  const [maxBudget, setMaxBudget] = useState<number | undefined>(undefined);
  const [layoutKeyword, setLayoutKeyword] = useState("");
  const [productType, setProductType] = useState("");
  const [minArea, setMinArea] = useState<number | undefined>(undefined);
  const [maxArea, setMaxArea] = useState<number | undefined>(undefined);
  const [orientation, setOrientation] = useState("");
  const [floorBand, setFloorBand] = useState("");

  const selectedUnitIds = useTradeGovernanceStore((s) => s.matchDraft.unitIds);
  const updateMatch = useTradeGovernanceStore((s) => s.updateMatch);
  const setSelectedUnitIds = (ids: number[] | ((prev: number[]) => number[])) => {
    if (selectedOpportunityId) updateMatch(selectedOpportunityId, {
      unitIds: typeof ids === "function" ? ids(useTradeGovernanceStore.getState().matchDraft.unitIds) : ids
    });
  };
  const [recipientPhoneLast4, setRecipientPhoneLast4] = useState("");
  const [includeTour, setIncludeTour] = useState(false);
  const [shareValidDays, setShareValidDays] = useState(7);
  const [sharePreviewVisible, setSharePreviewVisible] = useState(false);
  const [lastCreated, setLastCreated] = useState<ShareIssued>();
  const [issuer] = useState(() => new PublicShareIssuer());
  const [sharing, setSharing] = useState(false);

  const [rejectDialogVisible, setRejectDialogVisible] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<ReAiMatchedUnit | null>(null);
  const [rejectReasonCode, setRejectReasonCode] = useState("PRICE_HIGH");
  const [rejectReasonNote, setRejectReasonNote] = useState("");

  const [revokeTargetId, setRevokeTargetId] = useState<number | null>(null);
  const [revoking, setRevoking] = useState(false);

  const selectedCandidates = useMemo(() => {
    const candidates = matchResult?.candidates || [];
    return candidates.filter((item) => selectedUnitIds.includes(item.unit.id));
  }, [matchResult, selectedUnitIds]);

  const top3Candidates = useMemo(() => (matchResult?.candidates || []).slice(0, 3), [matchResult]);
  const selectedStock = JSON.stringify(selectedCandidates.map(({ unit: u }) => [u.id, u.version, u.totalPrice, u.unitStatus]));
  const readyToShare = canShare && !loading && !sharing && !revoking && selectedUnitIds.length > 0
    && selectedCandidates.length === selectedUnitIds.length;
  useEffect(() => {
    setLastCreated(undefined);
    setSharePreviewVisible(false);
    return () => issuer.reset();
  }, [issuer, shareScope, isActive, selectedOpportunityId, selectedUnitIds, selectedStock, recipientPhoneLast4, includeTour, shareValidDays]);

  const toggleUnitSelected = (unitId: number) => {
    setSelectedUnitIds((prev) => (prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId]));
  };

  const loadSeqRef = useRef(0);
  const loadCustomerMatchWorkspace = useCallback(
    async (overrideOppId?: number) => {
      const oppId = overrideOppId ?? selectedOpportunityId;
      const sequence = ++loadSeqRef.current;
      setMatchResult(null);
      setSituation(null);
      setAutoRecommendations([]);
      setShareGrants([]);
      setRejections([]);
      if (!oppId) return;
      setLoading(true);
      try {
        const [sit, autoList, shares, rejList] = await Promise.all([
          getRePurchaseSituation(oppId).catch(() => null),
          listReAutoRecommendations(oppId).catch(() => []),
          canShare ? listReShareGrants(oppId).catch(() => []) : Promise.resolve([]),
          listReMatchRejections(oppId).catch(() => [])
        ]);
        if (sequence !== loadSeqRef.current) return;
        setSituation(sit);
        setAutoRecommendations(autoList);
        setShareGrants(shares);
        setRejections(rejList);

        const filters = overrideOppId ? useTradeGovernanceStore.getState().matchDraft
          : { projectId, maxBudget, productType, layoutKeyword, minArea, maxArea, orientation, floorBand };
        const result = await matchReAiUnits({
          opportunityId: oppId,
          projectId: filters.projectId,
          maxBudget: filters.maxBudget,
          productType: filters.productType || undefined,
          layoutKeyword: filters.layoutKeyword?.trim() || undefined,
          minArea: filters.minArea,
          maxArea: filters.maxArea,
          orientation: filters.orientation || undefined,
          floorBand: filters.floorBand || undefined,
          limit: 10
        });
        if (sequence !== loadSeqRef.current) return;
        const state = useTradeGovernanceStore.getState();
        if (state.selectedOpportunityId !== oppId) return;
        setMatchResult(result);
        const validIds = new Set(result.candidates.map((c) => c.unit.id));
        const unitIds = state.matchDraft.unitIds.filter((id) => validIds.has(id));
        if (unitIds.length < state.matchDraft.unitIds.length) toast.warning("部分房源已不在可售候选中，请重新核对");
        updateMatch(oppId, { ...filters, unitIds });
      } catch (err) {
        if (sequence === loadSeqRef.current) {
          if (isOpportunityNotFoundError(err)) {
            setSelectedOpportunityId(undefined);
            setMatchResult(null);
            return;
          }
          toast.error(errMsg(err, "加载智能选房单失败"));
        }
      } finally {
        if (sequence === loadSeqRef.current) setLoading(false);
      }
    },
    [canShare, selectedOpportunityId, setSelectedOpportunityId, updateMatch, projectId, maxBudget, productType, layoutKeyword, minArea, maxArea, orientation, floorBand]
  );

  useEffect(() => {
    if (!isActive) return;
    void (async () => {
      const [opps] = await Promise.all([ensureOpportunities(), ensureProjects()]);
      const qOpp = Number(searchParams.get("opportunityId"));
      if (qOpp > 0 && opps.some((o) => o.id === qOpp)) {
        setSelectedOpportunityId(qOpp);
      }
    })();
  }, [isActive, ensureOpportunities, ensureProjects, searchParams, setSelectedOpportunityId]);

  const lastLoadedOppIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    setRevokeTargetId(null);
    setRevoking(false);
    if (!isActive || !selectedOpportunityId) {
      loadSeqRef.current++;
      lastLoadedOppIdRef.current = undefined;
      if (!isActive) return;
      setMatchResult(null);
      setSituation(null);
      setAutoRecommendations([]);
      setShareGrants([]);
      setRejections([]);
      return;
    }
    const current = shareScope + "/" + selectedOpportunityId;
    if (lastLoadedOppIdRef.current === current) return;
    lastLoadedOppIdRef.current = current;
    setRecipientPhoneLast4("");
    setIncludeTour(false);
    const draft = useTradeGovernanceStore.getState().matchDraft;
    setProjectId(draft.projectId);
    setMaxBudget(draft.maxBudget ?? selectedOpportunity?.budgetMax);
    setLayoutKeyword(draft.layoutKeyword ?? "");
    setProductType(draft.productType ?? "");
    setMinArea(draft.minArea);
    setMaxArea(draft.maxArea);
    setOrientation(draft.orientation ?? "");
    setFloorBand(draft.floorBand ?? "");
    void loadCustomerMatchWorkspace(selectedOpportunityId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, selectedOpportunityId, shareScope]);

  const handleAutoRecommend = async () => {
    if (!selectedOpportunityId) return;
    const id = selectedOpportunityId;
    try {
      await triggerReAutoRecommend(id, "MANUAL_RECALC");
      if (id !== selectedOpportunityId) return;
      toast.success("已触发 Top-3 智能重算");
      setAutoRecommendations(await listReAutoRecommendations(id));
    } catch (e) {
      toast.error(errMsg(e, "智能重算失败"));
    }
  };

  const handleLockUnitFromMatch = async (unitId: number, unitLabel: string) => {
    if (!selectedOpportunityId) return;
    try {
      await requestReUnitHold({ unitId, opportunityId: selectedOpportunityId });
      toast.success(`已为 ${unitLabel} 提交锁房申请`);
    } catch (e) {
      toast.error(errMsg(e, "锁房申请失败"));
    }
  };

  const openRejectDialog = (item: ReAiMatchedUnit) => {
    setRejectTarget(item);
    setRejectReasonCode("PRICE_HIGH");
    setRejectReasonNote("");
    setRejectDialogVisible(true);
  };

  const confirmRejectUnit = async () => {
    if (!selectedOpportunityId || !rejectTarget) return;
    try {
      await rejectReMatchedUnit(selectedOpportunityId, {
        unitId: rejectTarget.unit.id,
        reasonCode: rejectReasonCode,
        reasonNote: rejectReasonNote.trim() || undefined
      });
      toast.success(`已将 ${rejectTarget.unit.unitLabel} 标记为不合适并移出推荐`);
      setRejectDialogVisible(false);
      await loadCustomerMatchWorkspace();
    } catch (e) {
      toast.error(errMsg(e, "操作失败"));
    }
  };

  const handleRestoreRejection = async (unitId: number) => {
    if (!selectedOpportunityId) return;
    try {
      await restoreReMatchRejection(selectedOpportunityId, unitId);
      toast.success("已恢复该房源进入推荐候选");
      await loadCustomerMatchWorkspace();
    } catch (e) {
      toast.error(errMsg(e, "恢复失败"));
    }
  };

  const openSharePreview = () => {
    if (!readyToShare) return;
    if (!selectedOpportunityId) {
      toast.warning("请先选定客户家庭");
      return;
    }
    if (!selectedUnitIds.length) {
      toast.warning("请至少勾选一套房源后再生成外客分享页");
      return;
    }
    if (!/^\d{4}$/.test(recipientPhoneLast4.trim())) {
      toast.warning("请输入受邀家人手机号末4位数字");
      return;
    }
    setSharePreviewVisible(true);
  };

  const handleCreateShare = async () => {
    if (!selectedOpportunityId || !readyToShare || issuer.busy || !/^\d{4}$/.test(recipientPhoneLast4.trim())) return;
    setLastCreated(undefined);
    setSharing(true);
    try {
      const share = await issuer.submit(shareScope, {
        opportunityId: selectedOpportunityId,
        unitIds: [...selectedUnitIds],
        recipientPhoneLast4: recipientPhoneLast4.trim(),
        includeTour
      }, createPublicReShare, shareValidDays);
      if (!share) return;
      setSharePreviewVisible(false);
      setLastCreated(share);
      // The issuance receipt is authoritative. A second failed read must not prompt another issue.
      setShareGrants(rows => rows.some(row => row.id === share.id) ? rows : [share, ...rows]);
      toast.success(`已生成包含 ${selectedUnitIds.length} 套房源的外客分享页（有效期 ${shareValidDays} 天）`);
    } catch (e) {
      toast.error(errMsg(e, "生成分享链接失败"));
    } finally {
      setSharing(false);
    }
  };

  const copyShareUrl = async (row: ShareIssued) => {
    if (!canShare || !row.shareToken || row.revoked || row.opportunityId !== selectedOpportunityId
        || !(Date.parse(row.expiresAt) > Date.now())) {
      setLastCreated(undefined);
      return toast.warning("请刷新后核对选房单有效期和状态");
    }
    const full = `${window.location.origin}/public/re-share/${encodeURIComponent(row.shareToken)}`;
    try {
      await navigator.clipboard.writeText(full);
      toast.success("分享链接已复制到剪贴板");
    } catch {
      toast.info(full);
    }
  };

  const confirmRevokeShare = async () => {
    if (!canShare || !revokeTargetId || revoking || sharing) return;
    const seq = loadSeqRef.current;
    if (lastCreated?.id === revokeTargetId) setLastCreated(undefined);
    setShareGrants(rows => rows.map(row => row.id === revokeTargetId ? { ...row, shareToken: "" } : row));
    setRevoking(true);
    try {
      const result = await revokeReShareGrant(revokeTargetId);
      if (seq !== loadSeqRef.current) return;
      if (!result?.revoked) throw new Error("未确认撤回，请重试");
      setShareGrants(rows => rows.map(row => row.id === revokeTargetId ? { ...row, revoked: true } : row));
      toast.success("分享链接已撤回");
      setRevokeTargetId(null);
    } catch (e) {
      if (seq === loadSeqRef.current) toast.error(errMsg(e, "撤回未确认，请重试"));
    } finally {
      setRevoking(false);
    }
  };

  const parseFeedbackNote = (jsonStr?: string): string =>
    familyShareNotes(jsonStr)
      .filter((entry) => entry.note)
      .map((entry) => (entry.room ? `${entry.room} · ` : "") + entry.note)
      .join("；") || "暂未收到文字留言";

  const shareReactionEntries = (jsonStr?: string) => Object.entries(summarizeShareReactions(jsonStr));

  const allVisibleSelected =
    candPager.pagedRows.length > 0 && candPager.pagedRows.every((r) => selectedUnitIds.includes(r.unit.id));

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const pageIds = new Set(candPager.pagedRows.map((r) => r.unit.id));
      setSelectedUnitIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      const merged = new Set([...selectedUnitIds, ...candPager.pagedRows.map((r) => r.unit.id)]);
      setSelectedUnitIds(Array.from(merged));
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="mb-2 text-base font-semibold text-fg">{pageLabel || "帮客户选房"}</h2>
          <div className="flex flex-wrap gap-1.5">
            {visibleSteps.map((s, idx) => (
              <Button
                key={s.key}
                size="xs"
                variant={activeStep === s.key ? "primary" : "outline"}
                onClick={() => goStep(s.key)}
              >
                {idx + 1}. {s.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            size="sm"
            className="w-[260px]"
            placeholder="选定客户家庭"
            value={selectedOpportunityId ? String(selectedOpportunityId) : SENTINEL_ALL}
            onValueChange={(v) => setSelectedOpportunityId(v === SENTINEL_ALL ? undefined : Number(v))}
            options={[
              { value: SENTINEL_ALL, label: "选定客户家庭" },
              ...opportunities.map((o) => ({ value: String(o.id), label: o.title }))
            ]}
          />
          {hasPermission("biz_real_estate:ai") && <Button size="sm" variant="soft"
            onClick={() => navigate("/apps/real_estate/matching/selection" + (selectedOpportunityId ? "?opportunityId=" + selectedOpportunityId : ""))}>
            智能选盘
          </Button>}
          {selectedOpportunityId && (
            <Button variant="outline" size="sm" loading={loading} onClick={() => void loadCustomerMatchWorkspace()}>
              刷新数据
            </Button>
          )}
        </div>
      </div>

      {activeStep === "waitlist" ? (
        <MatchWaitlistPane
          opportunityId={selectedOpportunityId}
          onGoQuote={onGoQuote}
          onScheduleVisit={(oppId, pCode, uLbl) => onScheduleVisit?.(oppId, pCode, uLbl)}
          onOpenCustomer={onOpenCustomer}
        />
      ) : !selectedOpportunityId ? (
        <SurfaceCard>
          <EmptyState title="请先在上方选择或去「客户」列表选定一位购房客户" />
        </SurfaceCard>
      ) : activeStep === "needs" ? (
        <MatchNeedsPane
          opportunityId={selectedOpportunityId}
          situation={situation}
          onUpdated={() => void loadCustomerMatchWorkspace()}
          onGoRecommend={() => goStep("recommendations")}
          onOpenCustomer={onOpenCustomer}
        />
      ) : activeStep === "compare" ? (
        <MatchComparePane
          opportunityId={selectedOpportunityId}
          selectedCandidates={selectedCandidates}
          onGoShare={() => goStep("shares")}
          onGoQuote={(oppId, pid, uid) => onGoQuote?.(oppId, pid, uid)}
          onScheduleVisit={(oppId, pCode, uLbl) => onScheduleVisit?.(oppId, pCode, uLbl)}
        />
      ) : (
        <>
          {/* 已确认约束与补问摘要 */}
          {selectedOpportunity && (
            <SurfaceCard padding="sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-sm text-fg" title={selectedOpportunity.opportunityCode}>
                    {selectedOpportunity.title}
                  </strong>
                  <div className="text-xs text-fg-muted">
                    负责人：{selectedOpportunity.ownerUserName || "-"} · 预算区间：
                    {formatExactMoneyRange(selectedOpportunity.budgetMin, selectedOpportunity.budgetMax)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(situation?.nextVerificationItems || []).slice(0, 2).map((q) => (
                    <StatusBadge key={q} tone="warning">
                      待补充：{q}
                    </StatusBadge>
                  ))}
                  <Button variant="link" size="xs" onClick={() => goStep("needs")}>
                    修改需求标准
                  </Button>
                </div>
              </div>
              {matchResult?.disclaimer && (
                <InlineAlert tone="info" title={matchResult.disclaimer} className="mt-2" />
              )}
            </SurfaceCard>
          )}

          {/* 完整实战筛选条 */}
          <SurfaceCard padding="sm">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                size="sm"
                className="w-[155px]"
                value={projectId ? String(projectId) : SENTINEL_ALL}
                onValueChange={(v) => setProjectId(v === SENTINEL_ALL ? undefined : Number(v))}
                options={[
                  { value: SENTINEL_ALL, label: "限定项目（全部）" },
                  ...projects.map((p) => ({ value: String(p.id), label: p.projectName }))
                ]}
              />
              <Input
                className="h-8 w-[120px] text-xs"
                value={layoutKeyword}
                onChange={(e) => setLayoutKeyword(e.target.value)}
                placeholder="户型如 三室"
              />
              <Select
                size="sm"
                className="w-[115px]"
                value={productType || SENTINEL_ALL}
                onValueChange={(v) => setProductType(v === SENTINEL_ALL ? "" : v)}
                options={[
                  { value: SENTINEL_ALL, label: "产品类型" },
                  { value: "RESIDENTIAL", label: "住宅" },
                  { value: "GARDEN_HOUSE", label: "洋房" },
                  { value: "APARTMENT", label: "公寓" },
                  { value: "PARKING", label: "车位" }
                ]}
              />
              <div className="flex items-center gap-1.5">
                <span className="whitespace-nowrap text-xs text-fg-secondary">预算上限</span>
                <div className="w-[210px]">
                  <ReMoneyInput value={maxBudget} onChange={setMaxBudget} placeholder="最高预算(元)" />
                </div>
              </div>
              <Input
                type="number"
                className="h-8 w-[84px] text-xs"
                min={0}
                value={minArea ?? ""}
                onChange={(e) => setMinArea(e.target.value ? Number(e.target.value) : undefined)}
                placeholder="最小㎡"
              />
              <span className="text-xs text-fg-muted">-</span>
              <Input
                type="number"
                className="h-8 w-[84px] text-xs"
                min={0}
                value={maxArea ?? ""}
                onChange={(e) => setMaxArea(e.target.value ? Number(e.target.value) : undefined)}
                placeholder="最大㎡"
              />
              <Select
                size="sm"
                className="w-[104px]"
                value={orientation || SENTINEL_ALL}
                onValueChange={(v) => setOrientation(v === SENTINEL_ALL ? "" : v)}
                options={[
                  { value: SENTINEL_ALL, label: "朝向" },
                  { value: "南北", label: "南北通透" },
                  { value: "南", label: "朝南" },
                  { value: "东", label: "东向" },
                  { value: "西", label: "西向" }
                ]}
              />
              <Select
                size="sm"
                className="w-[110px]"
                value={floorBand || SENTINEL_ALL}
                onValueChange={(v) => setFloorBand(v === SENTINEL_ALL ? "" : v)}
                options={[
                  { value: SENTINEL_ALL, label: "楼层段" },
                  { value: "LOW", label: "低层(1-5F)" },
                  { value: "MID", label: "中层(6-15F)" },
                  { value: "HIGH", label: "高层(16F+)" }
                ]}
              />
              <Button variant="primary" size="sm" loading={loading} onClick={() => void loadCustomerMatchWorkspace()}>
                重算匹配
              </Button>
              {(!handle || activeStep === "recommendations") && (
                <Button variant="outline" size="sm" onClick={() => void handleAutoRecommend()}>
                  生成 Top-3 方案
                </Button>
              )}
            </div>
          </SurfaceCard>

          {/* Top-3 可解释推荐卡片 */}
          {activeStep === "recommendations" && top3Candidates.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {top3Candidates.map((item, idx) => (
                <SurfaceCard key={item.unit.id} className="flex flex-col justify-between gap-2">
                  <div>
                    <SectionCardHeader
                      title={
                        <span className="inline-flex items-center gap-1.5">
                          <StatusBadge tone="success">TOP {idx + 1}</StatusBadge>
                          <span>
                            {item.projectName} · {item.unit.unitLabel}
                          </span>
                        </span>
                      }
                      extra={
                        <strong className="text-xs tabular-nums text-brand-text">
                          {formatExactMoney(item.unit.totalPrice)}
                        </strong>
                      }
                    />
                    <div className="mb-1 text-xs font-semibold text-fg">
                      {item.unit.layoutText || "-"} · {item.unit.areaSqm || "-"}㎡ ·{" "}
                      {item.unit.orientation || "朝向待补"} · {item.unit.floorNo ? `${item.unit.floorNo}层` : "-"}
                    </div>
                    <div className="mb-1.5 text-[11px] text-fg-muted">
                      房态核验：
                      {item.unit.lastVerifiedAt
                        ? String(item.unit.lastVerifiedAt).replace("T", " ").slice(0, 16)
                        : "实时在售"}
                    </div>
                    <p className="my-1 text-xs leading-relaxed text-fg-secondary">
                      <strong className="text-fg">为何合适：</strong>
                      {formatMatchNote(item.matchReason)}
                    </p>
                    {item.tradeOffs?.length ? (
                      <p className="my-1 text-xs leading-relaxed text-fg-secondary">
                        <strong className="text-fg">取舍提示：</strong>
                        {item.tradeOffs.map((t) => formatMatchNote(t)).join("；")}
                      </p>
                    ) : null}
                    {item.adverseFactorNotes?.length ? (
                      <p className="my-1 text-xs leading-relaxed text-danger">
                        <strong>不利因素：</strong>
                        {item.adverseFactorNotes.map((t) => formatMatchNote(t)).join("；")}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-dashed border-line-subtle pt-2">
                    <Button
                      size="xs"
                      variant={selectedUnitIds.includes(item.unit.id) ? "soft" : "outline"}
                      onClick={() => toggleUnitSelected(item.unit.id)}
                    >
                      {selectedUnitIds.includes(item.unit.id) ? "已勾选对比/分享" : "+ 加入对比/分享"}
                    </Button>
                    <div className="flex items-center gap-1">
                      {canTrade && (
                        <>
                          <Button
                            size="xs"
                            variant="link"
                            onClick={() =>
                              onScheduleVisit?.(
                                selectedOpportunityId,
                                projects.find((p) => p.id === item.unit.projectId)?.projectCode,
                                item.unit.unitLabel
                              )
                            }
                          >
                            约看
                          </Button>
                          <Button
                            size="xs"
                            variant="link"
                            onClick={() => onGoQuote?.(selectedOpportunityId, item.unit.projectId, item.unit.id)}
                          >
                            报价
                          </Button>
                        </>
                      )}
                      <Button size="xs" variant="dangerOutline" onClick={() => openRejectDialog(item)}>
                        标记不合适
                      </Button>
                    </div>
                  </div>
                </SurfaceCard>
              ))}
            </div>
          )}

          {/* 候选房源明细表 */}
          <SurfaceCard>
            <SectionCardHeader
              title={`${
                activeStep === "shares" ? "勾选要发给家人的在售房源" : "实时可售候选房源清单"
              }（已选 ${selectedUnitIds.length} 套）`}
              extra={
                <>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={selectedCandidates.length < 1}
                    onClick={() => goStep("compare")}
                  >
                    去横向对比与月供测算（{selectedCandidates.length}）
                  </Button>
                  {canShare && activeStep !== "shares" && (
                    <Button
                      size="xs"
                      variant="soft"
                      disabled={selectedCandidates.length < 1}
                      onClick={() => goStep("shares")}
                    >
                      去生成家庭选房单
                    </Button>
                  )}
                </>
              }
            />

            <DataTableShell>
              <thead>
                <tr>
                  <th className={TH_CLS}>
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAllVisible}
                      aria-label="全选当前页"
                    />
                  </th>
                  <th className={TH_CLS}>项目</th>
                  <th className={TH_CLS}>房号 / 户型 / 朝向</th>
                  <th className={TH_CLS}>参考总价</th>
                  <th className={TH_CLS}>为何合适</th>
                  <th className={TH_CLS}>权衡与风险提示</th>
                  <th className={TH_CLS}>操作</th>
                </tr>
              </thead>
              <tbody>
                {!candPager.pagedRows.length ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-fg-muted">
                      {loading ? <span className="sb-delayed-loading">正在匹配实时在售房源...</span> : "暂无符合条件的候选房源"}
                    </td>
                  </tr>
                ) : (
                  candPager.pagedRows.map((row) => (
                    <tr key={row.unit.id} className="hover:bg-surface-hover/50">
                      <td className={TD_CLS}>
                        <input
                          type="checkbox"
                          checked={selectedUnitIds.includes(row.unit.id)}
                          onChange={() => toggleUnitSelected(row.unit.id)}
                          aria-label={`选择 ${row.unit.unitLabel}`}
                        />
                      </td>
                      <td className={TD_CLS}>{row.projectName}</td>
                      <td className={TD_CLS}>
                        <div className="font-semibold text-fg">{row.unit.unitLabel}</div>
                        <div className="text-[11px] text-fg-muted">
                          {row.unit.layoutText || "-"} · {row.unit.areaSqm || "-"}㎡ · {row.unit.orientation || "-"}
                        </div>
                      </td>
                      <td className={TD_CLS}>{formatExactMoney(row.unit.totalPrice)}</td>
                      <td className={TD_CLS}>{formatMatchNote(row.matchReason)}</td>
                      <td className={TD_CLS}>
                        {row.tradeOffs?.length ? <div>{row.tradeOffs.map((t) => formatMatchNote(t)).join("；")}</div> : null}
                        {row.adverseFactorNotes?.length ? (
                          <div className="text-danger">
                            注意：{row.adverseFactorNotes.map((t) => formatMatchNote(t)).join("；")}
                          </div>
                        ) : null}
                      </td>
                      <td className={TD_CLS}>
                        <div className="flex flex-wrap items-center gap-1">
                          {canTrade && (
                            <>
                              <Button
                                size="xs"
                                variant="link"
                                onClick={() =>
                                  onScheduleVisit?.(
                                    selectedOpportunityId,
                                    projects.find((p) => p.id === row.unit.projectId)?.projectCode,
                                    row.unit.unitLabel
                                  )
                                }
                              >
                                约看
                              </Button>
                              <Button
                                size="xs"
                                variant="link"
                                onClick={() => onGoQuote?.(selectedOpportunityId, row.unit.projectId, row.unit.id)}
                              >
                                报价
                              </Button>
                              <Button
                                size="xs"
                                variant="soft"
                                onClick={() => void handleLockUnitFromMatch(row.unit.id, row.unit.unitLabel)}
                              >
                                锁房
                              </Button>
                            </>
                          )}
                          <Button size="xs" variant="dangerOutline" onClick={() => openRejectDialog(row)}>
                            不合适
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </DataTableShell>

            <ReTablePager
              page={candPager.page}
              size={candPager.size}
              total={candPager.total}
              onPageChange={candPager.setPage}
              onSizeChange={candPager.setSize}
            />

            {canShare && (activeStep === "shares" || !handle) && (
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line pt-3">
                <div>
                  <strong className="text-xs text-fg">对受邀家庭成员发出只读选房单</strong>
                  <div className="text-[11px] text-fg-muted">
                    已选 {selectedUnitIds.length} 套：
                    {selectedCandidates.map((c) => c.unit.unitLabel).join("、") || "暂未勾选"}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    size="sm"
                    className="w-[115px]"
                    value={String(shareValidDays)}
                    onValueChange={(v) => setShareValidDays(Number(v))}
                    options={[
                      { value: "3", label: "有效 3 天" },
                      { value: "7", label: "有效 7 天" },
                      { value: "14", label: "有效 14 天" },
                      { value: "30", label: "有效 30 天" }
                    ]}
                  />
                  <Input
                    className="h-8 w-[145px] text-xs"
                    maxLength={4}
                    value={recipientPhoneLast4}
                    onChange={(e) => setRecipientPhoneLast4(e.target.value)}
                    placeholder="受邀人手机末4位"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!readyToShare}
                    onClick={openSharePreview}
                  >
                    预览并生成分享链接
                  </Button>
                  <label className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={includeTour} onChange={e=>setIncludeTour(e.target.checked)}/>附上已核验的楼栋与配套</label>
                  {lastCreated && (
                    <Button variant="outline" size="sm" onClick={() => void copyShareUrl(lastCreated)}>
                      复制最新链接
                    </Button>
                  )}
                </div>
              </div>
            )}
          </SurfaceCard>

          {/* 下半区 */}
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
            {canShare && (activeStep === "shares" || !handle) && (
              <div className="lg:col-span-12">
                <SurfaceCard>
                  <SectionCardHeader title="已发外客选房单 · 家人收藏/排除与复看问题（支持即时撤回）" />
                  <DataTableShell>
                    <thead>
                      <tr>
                        <th className={TH_CLS}>分享凭证</th>
                        <th className={TH_CLS}>状态</th>
                        <th className={TH_CLS}>有效期至</th>
                        <th className={TH_CLS}>家人收藏 / 排除汇总</th>
                        <th className={TH_CLS}>获准分享的现场问题 / 意见</th>
                        <th className={TH_CLS}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!sharePager.pagedRows.length ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-fg-muted">
                            暂未发出外客选房单
                          </td>
                        </tr>
                      ) : (
                        sharePager.pagedRows.map((row) => {
                          const entries = shareReactionEntries(row.memberFeedbackJson);
                          const expired = !(Date.parse(row.expiresAt) > Date.now());
                          const usable = !row.revoked && !expired && !!row.shareToken;
                          return (
                            <tr key={row.id} className="hover:bg-surface-hover/50">
                              <td className={TD_CLS}>{usable ? String(row.shareToken).slice(0, 10) + "…" : "—"}</td>
                              <td className={TD_CLS}>
                                <StatusBadge tone={usable ? "success" : "neutral"}>
                                  {row.revoked ? "已撤回" : expired ? "已过期" : usable ? "已发出" : "待核对"}
                                </StatusBadge>
                              </td>
                              <td className={TD_CLS}>{String(row.expiresAt || "").slice(0, 16) || "-"}</td>
                              <td className={TD_CLS}>
                                {entries.length ? (
                                  <div className="flex flex-wrap gap-1">
                                    {entries.map(([unitLbl, stat]) => (
                                      <StatusBadge key={unitLbl} tone="neutral">
                                        {unitLbl}：收藏 {stat.favorites} / 排除 {stat.excludes}
                                      </StatusBadge>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-fg-muted">暂无标记</span>
                                )}
                              </td>
                              <td className={TD_CLS}>{parseFeedbackNote(row.memberFeedbackJson)}</td>
                              <td className={TD_CLS}>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {usable && revisitQuestions(row.memberFeedbackJson) && (
                                    <Button
                                      size="xs"
                                      variant="link"
                                      onClick={() =>
                                        onScheduleVisit?.(row.opportunityId, undefined, undefined, row.id)
                                      }
                                    >
                                      带着问题约复看
                                    </Button>
                                  )}
                                  {usable && <Button size="xs" variant="link" onClick={() => void copyShareUrl(row)}>
                                    复制
                                  </Button>}
                                  {!row.revoked && (
                                    <Button
                                      size="xs"
                                      variant="dangerOutline"
                                      disabled={sharing || revoking}
                                      onClick={() => setRevokeTargetId(row.id)}
                                    >
                                      撤回
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </DataTableShell>
                  <ReTablePager
                    page={sharePager.page}
                    size={sharePager.size}
                    total={sharePager.total}
                    onPageChange={sharePager.setPage}
                    onSizeChange={sharePager.setSize}
                  />
                </SurfaceCard>
              </div>
            )}

            {activeStep === "recommendations" && (
              <>
                <div className="lg:col-span-7">
                  <SurfaceCard>
                    <SectionCardHeader title="自动推盘 Top-3 历史批次" />
                    <DataTableShell>
                      <thead>
                        <tr>
                          <th className={TH_CLS}>触发来源</th>
                          <th className={TH_CLS}>房源与待核实信息</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!autoRecommendations.length ? (
                          <tr>
                            <td colSpan={2} className="py-8 text-center text-xs text-fg-muted">
                              暂无推盘历史批次
                            </td>
                          </tr>
                        ) : (
                          autoRecommendations.map((row, i) => (
                            <tr key={row.id ?? i} className="hover:bg-surface-hover/50">
                              <td className={TD_CLS}>
                                {formatEnumLabel(row.triggerSource, "系统触发")}
                              </td>
                              <td className={TD_CLS}>
                                {row.status !== "ACTIVE" ? (
                                  <p className="text-fg-muted">{row.invalidReason || "历史结果已失效"}</p>
                                ) : (row.topRecommendations || []).length ? (
                                  (row.topRecommendations || []).map((item: any) => (
                                    <p key={item.unit.id}>
                                      {item.projectName} · {item.unit.unitLabel} ·{" "}
                                      {formatExactMoney(item.unit.totalPrice)}
                                    </p>
                                  ))
                                ) : (
                                  <p>暂无匹配房源</p>
                                )}
                                {(row.followUpQuestions || []).map((q: string) => (
                                  <p key={q} className="text-fg-muted">
                                    补问：{q}
                                  </p>
                                ))}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </DataTableShell>
                  </SurfaceCard>
                </div>

                <div className="lg:col-span-5">
                  <SurfaceCard>
                    <SectionCardHeader title={`已标记不合适的房源（自动排除 · 可恢复）(${rejections.length})`} />
                    {!rejections.length ? (
                      <EmptyState title="暂无已排除房源" />
                    ) : (
                      <DataTableShell>
                        <thead>
                          <tr>
                            <th className={TH_CLS}>房源</th>
                            <th className={TH_CLS}>原因</th>
                            <th className={TH_CLS}>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rejections.map((row) => (
                            <tr key={row.id} className="hover:bg-surface-hover/50">
                              <td className={TD_CLS}>
                                {row.projectName} · {row.unitLabel}
                              </td>
                              <td className={TD_CLS}>
                                <div>
                                  {REJECT_REASONS.find((r) => r.value === row.reasonCode)?.label || row.reasonCode}
                                </div>
                                {row.reasonNote && <div className="text-[11px] text-fg-muted">{row.reasonNote}</div>}
                              </td>
                              <td className={TD_CLS}>
                                <Button
                                  size="xs"
                                  variant="link"
                                  onClick={() => void handleRestoreRejection(row.unitId)}
                                >
                                  恢复
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </DataTableShell>
                    )}
                  </SurfaceCard>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* 标记不合适弹窗 */}
      <ModalDialog
        open={rejectDialogVisible}
        onOpenChange={setRejectDialogVisible}
        title="标记该房源不合适（自动移出后续推荐）"
        maxWidth="440px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRejectDialogVisible(false)}>
              取消
            </Button>
            <Button variant="danger" size="sm" onClick={() => void confirmRejectUnit()}>
              确认排除
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          {rejectTarget && (
            <p className="font-semibold text-fg">
              {rejectTarget.projectName} · {rejectTarget.unit.unitLabel}
            </p>
          )}
          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">
              不合适原因 <span className="text-danger">*</span>
            </span>
            <Select
              size="sm"
              value={rejectReasonCode}
              onValueChange={setRejectReasonCode}
              options={REJECT_REASONS}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">补充说明（选填）</span>
            <Input
              value={rejectReasonNote}
              onChange={(e) => setRejectReasonNote(e.target.value)}
              placeholder="如：客户介意临主干道噪音"
            />
          </label>
        </div>
      </ModalDialog>

      {/* 发送前合规预览弹窗 */}
      <ModalDialog
        open={canShare && sharePreviewVisible}
        onOpenChange={setSharePreviewVisible}
        title="发送前外客选房单合规预览"
        maxWidth="600px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setSharePreviewVisible(false)}>
              返回修改
            </Button>
            <Button variant="primary" size="sm" disabled={!readyToShare} onClick={() => void handleCreateShare()}>
              确认生成外客链接
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs">
          <InlineAlert
            tone="warning"
            title="隐私与合规校验通过：已自动过滤内部底价、佣金提成、未批补贴与内部结算电话，外客需输入手机尾号后 4 位核验查看。"
          />
          <p className="text-fg-secondary">
            <strong className="text-fg">受邀核验尾号：</strong>
            {recipientPhoneLast4} · <strong className="text-fg">有效期：</strong>
            {shareValidDays} 天
            {includeTour ? " · 附已核验的楼栋与配套" : ""}
          </p>
          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>项目</th>
                <th className={TH_CLS}>房号 / 户型</th>
                <th className={TH_CLS}>对外参考总价</th>
              </tr>
            </thead>
            <tbody>
              {selectedCandidates.map((row) => (
                <tr key={row.unit.id}>
                  <td className={TD_CLS}>{row.projectName}</td>
                  <td className={TD_CLS}>
                    {row.unit.unitLabel} · {row.unit.layoutText || "-"}
                  </td>
                  <td className={TD_CLS}>{formatExactMoney(row.unit.totalPrice)}</td>
                </tr>
              ))}
            </tbody>
          </DataTableShell>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={canShare && revokeTargetId !== null}
        onOpenChange={(o) => {
          if (!o) setRevokeTargetId(null);
        }}
        title="撤回外客分享"
        description="撤回后外客将无法再打开此选房单，确认立即撤回？"
        danger
        loading={revoking}
        onConfirm={confirmRevokeShare}
      />
    </section>
  );
}
