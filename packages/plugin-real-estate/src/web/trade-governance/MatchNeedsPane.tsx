import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";
import {
  addRePreference,
  getReOpportunityDetail,
  triggerReAutoRecommend,
  updateReOpportunity,
  type ReOpportunityDetail,
  type RePurchaseSituation
} from "../../api";
import { formatExactMoneyRange } from "../../utils/re-money";
import { ReMoneyInput } from "./ReMoneyInput";
import { isOpportunityNotFoundError } from "../RePaneRouteContext";
import { DataTableShell, SENTINEL_NONE, SectionCardHeader, TD_CLS, TH_CLS, errMsg, useTradeGovernanceStore } from "./_shared";

const CATEGORY_OPTIONS = [
  { label: "户型 / 居室", value: "LAYOUT" },
  { label: "区域 / 板块", value: "LOCATION" },
  { label: "面积 / 楼层", value: "AREA_FLOOR" },
  { label: "学区 / 配套", value: "SCHOOL_FACILITY" },
  { label: "交付 / 装修", value: "DELIVERY_DECO" },
  { label: "通勤 / 车位", value: "COMMUTE_PARKING" }
];

export interface MatchNeedsPaneProps {
  opportunityId: number;
  situation: RePurchaseSituation | null;
  onUpdated?: () => void;
  onGoRecommend?: () => void;
  onOpenCustomer?: (oppId: number) => void;
}

export function MatchNeedsPane({
  opportunityId,
  situation,
  onUpdated,
  onGoRecommend,
  onOpenCustomer
}: MatchNeedsPaneProps) {
  const setSelectedOpportunityId = useTradeGovernanceStore((s) => s.setSelectedOpportunityId);
  const [loading, setLoading] = useState(false);
  const [savingHard, setSavingHard] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const [detail, setDetail] = useState<ReOpportunityDetail | null>(null);

  const [title, setTitle] = useState("");
  const [budgetMin, setBudgetMin] = useState<number | undefined>(undefined);
  const [budgetMax, setBudgetMax] = useState<number | undefined>(undefined);
  const [stage, setStage] = useState("NEW");
  const [nextAction, setNextAction] = useState("");

  const [proposerMemberId, setProposerMemberId] = useState<number | undefined>(undefined);
  const [category, setCategory] = useState("LAYOUT");
  const [requirementLevel, setRequirementLevel] = useState<"REQUIRED" | "PREFERRED" | "EXCLUDED">("REQUIRED");
  const [content, setContent] = useState("");

  const loadDetail = useCallback(async () => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      const res = await getReOpportunityDetail(opportunityId);
      setDetail(res);
      setTitle(res.title || "");
      setBudgetMin(res.budgetMin);
      setBudgetMax(res.budgetMax);
      setStage(res.stage || "NEW");
      setNextAction(res.nextAction || "");
    } catch (e) {
      if (isOpportunityNotFoundError(e)) {
        setSelectedOpportunityId(undefined);
        return;
      }
      toast.error(errMsg(e, "读取客户购房需求失败"));
    } finally {
      setLoading(false);
    }
  }, [opportunityId, setSelectedOpportunityId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const saveHardCriteria = async () => {
    if (!detail || !title.trim()) {
      toast.warning("请填写购房计划标题");
      return;
    }
    setSavingHard(true);
    try {
      await updateReOpportunity(detail.id, {
        title: title.trim(),
        budgetMin,
        budgetMax,
        stage,
        nextAction: nextAction.trim() || undefined,
        expectedVersion: detail.version
      });
      await triggerReAutoRecommend(detail.id, "NEEDS_UPDATED").catch(() => undefined);
      toast.success("全家硬条件已保存，并已联动刷新推荐房源");
      await loadDetail();
      onUpdated?.();
    } catch (e) {
      toast.error(errMsg(e, "保存失败"));
    } finally {
      setSavingHard(false);
    }
  };

  const submitPreference = async () => {
    if (!detail || !content.trim()) {
      toast.warning("请填写具体购房诉求（如：必须三房、南北通透、低楼层带电梯）");
      return;
    }
    setSavingPref(true);
    try {
      await addRePreference(detail.id, {
        proposerMemberId,
        isJointRequirement: !proposerMemberId,
        category,
        requirementLevel,
        content: content.trim()
      });
      setContent("");
      await triggerReAutoRecommend(detail.id, "PREF_ADDED").catch(() => undefined);
      toast.success("成员诉求已入档并更新选房标准");
      await loadDetail();
      onUpdated?.();
    } catch (e) {
      toast.error(errMsg(e, "新增诉求失败"));
    } finally {
      setSavingPref(false);
    }
  };

  const memberName = (memberId?: number, proposerLabel?: string): string => {
    if (proposerLabel) return proposerLabel;
    if (!memberId) return "全家共同";
    const m = detail?.familyMembers?.find((x) => x.id === memberId);
    return m ? `${m.salutation}${m.roles?.length ? `（${m.roles.join("/")}）` : ""}` : `成员 #${memberId}`;
  };

  if (loading && !detail) {
    return (
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <Skeleton className="h-72 lg:col-span-5" />
        <Skeleton className="h-72 lg:col-span-7" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
      {/* 左侧：全家硬性红线编辑 */}
      <div className="flex flex-col gap-3 lg:col-span-5">
        <SurfaceCard>
          <SectionCardHeader
            title="全家购房硬性红线（修改后自动联动重算）"
            extra={
              <Button variant="link" size="xs" onClick={() => onOpenCustomer?.(opportunityId)}>
                查看完整客户档案
              </Button>
            }
          />
          <div className="flex flex-col gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">
                购房计划标题 <span className="text-danger">*</span>
              </span>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="如：城南三房改善" />
            </label>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">预算下限（元）</span>
                <ReMoneyInput value={budgetMin} onChange={setBudgetMin} placeholder="如 2000000" />
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">预算上限（元）</span>
                <ReMoneyInput value={budgetMax} onChange={setBudgetMax} placeholder="如 2800000" />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">当前预算摘要</span>
              <div>
                <StatusBadge tone="primary">{formatExactMoneyRange(budgetMin, budgetMax)}</StatusBadge>
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">下一步跟进/核实计划</span>
              <Input
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="如：周末带父母复看1203采光"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button variant="primary" size="sm" loading={savingHard} onClick={() => void saveHardCriteria()}>
                保存硬条件并重算推荐
              </Button>
              <Button variant="soft" size="sm" onClick={() => onGoRecommend?.()}>
                按当前需求看 AI 好房
              </Button>
            </div>
          </div>
        </SurfaceCard>

        {situation && (
          <SurfaceCard>
            <SectionCardHeader title="家庭内部冲突与待补问清单" />
            {situation.statementConflicts?.length ? (
              <div className="mb-2.5 flex flex-col gap-1.5">
                {situation.statementConflicts.map((c, idx) => (
                  <InlineAlert
                    key={idx}
                    tone="warning"
                    title={`分歧：${c.topic || "成员意见不一致"}`}
                  >
                    原表述：{c.priorStatement} 更新为：{c.latestStatement}（{c.dateLabel}）
                  </InlineAlert>
                ))}
              </div>
            ) : null}

            {situation.nextVerificationItems?.length ? (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-fg">下次沟通建议补问：</div>
                <div className="flex flex-wrap gap-1.5">
                  {situation.nextVerificationItems.map((q) => (
                    <StatusBadge key={q} tone="warning">
                      {q}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            ) : !situation.statementConflicts?.length ? (
              <EmptyState title="当前家庭需求暂无明显冲突" />
            ) : null}
          </SurfaceCard>
        )}
      </div>

      {/* 右侧：家庭成员诉求矩阵 */}
      <div className="lg:col-span-7">
        <SurfaceCard>
          <SectionCardHeader
            title={`家庭成员诉求与软/硬偏好（${detail?.preferences?.length || 0} 条）`}
            extra={<span className="text-xs text-fg-muted">支持指定到具体家庭成员或全家共同</span>}
          />

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Select
              size="sm"
              className="w-[132px]"
              value={proposerMemberId ? String(proposerMemberId) : SENTINEL_NONE}
              onValueChange={(v) => setProposerMemberId(v === SENTINEL_NONE ? undefined : Number(v))}
              options={[
                { value: SENTINEL_NONE, label: "全家共同" },
                ...(detail?.familyMembers || []).map((m) => ({
                  value: String(m.id),
                  label: `${m.salutation}${m.roles?.length ? `(${m.roles.join("/")})` : ""}`
                }))
              ]}
            />
            <Select
              size="sm"
              className="w-[120px]"
              value={category}
              onValueChange={setCategory}
              options={CATEGORY_OPTIONS}
            />
            <Select
              size="sm"
              className="w-[106px]"
              value={requirementLevel}
              onValueChange={(v) => setRequirementLevel(v as "REQUIRED" | "PREFERRED" | "EXCLUDED")}
              options={[
                { value: "REQUIRED", label: "硬性必需" },
                { value: "PREFERRED", label: "优先偏好" },
                { value: "EXCLUDED", label: "明确排除" }
              ]}
            />
            <Input
              className="h-8 min-w-[180px] flex-1 text-xs"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="如：必须三房、南北通透、低楼层带电梯"
              onKeyDown={(e) => {
                if (e.key === "Enter") void submitPreference();
              }}
            />
            <Button variant="primary" size="sm" loading={savingPref} onClick={() => void submitPreference()}>
              添加诉求
            </Button>
          </div>

          <DataTableShell>
            <thead>
              <tr>
                <th className={TH_CLS}>提出人</th>
                <th className={TH_CLS}>强度</th>
                <th className={TH_CLS}>维度</th>
                <th className={TH_CLS}>诉求内容</th>
              </tr>
            </thead>
            <tbody>
              {(detail?.preferences || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-fg-muted">
                    暂无家庭成员诉求记录
                  </td>
                </tr>
              ) : (
                (detail?.preferences || []).map((row) => (
                  <tr key={row.id} className="hover:bg-surface-hover/50">
                    <td className={TD_CLS}>{memberName(row.proposerMemberId, row.proposerLabel)}</td>
                    <td className={TD_CLS}>
                      <StatusBadge
                        tone={
                          row.requirementLevel === "REQUIRED"
                            ? "danger"
                            : row.requirementLevel === "EXCLUDED"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {row.requirementLevel === "REQUIRED"
                          ? "硬性必需"
                          : row.requirementLevel === "EXCLUDED"
                            ? "明确排除"
                            : "优先偏好"}
                      </StatusBadge>
                    </td>
                    <td className={TD_CLS}>
                      {CATEGORY_OPTIONS.find((c) => c.value === row.category)?.label || row.category}
                    </td>
                    <td className={TD_CLS}>{row.content}</td>
                  </tr>
                ))
              )}
            </tbody>
          </DataTableShell>
        </SurfaceCard>
      </div>
    </div>
  );
}
