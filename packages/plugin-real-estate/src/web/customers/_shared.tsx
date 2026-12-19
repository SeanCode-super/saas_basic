import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Image as ImageIcon,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
  Star,
  UserCheck
} from "lucide-react";
import { extractApiErrorMessage, getAuthBridge, queryKeys, renderSafeMarkdown } from "@saas-basics/core-sdk";
import { fetchCurrentUser, type AuthCurrentUser } from "@saas-basics/core-sdk/api/auth";
import { isSuperAdminSubject, subjectHasPermission } from "@saas-basics/shared-domain";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer,
  cn
} from "@saas-basics/ui";
import {
  applyAdvisorCrmSync,
  executeAdvisorAgent,
  generateAdvisorProposalCard,
  generateReBuyerProposal,
  generateReDealCopilot,
  getAdvisorBattleCard,
  getReKnowledgeStatus,
  getRePurchaseSituation,
  listAdvisorAgentHistory,
  planAdvisorAgent,
  previewAdvisorCrmSync,
  runAdvisorCallRoleplay,
  runAdvisorReplyCopilotScreenshot,
  streamAdvisorReplyCopilot,
  syncReKnowledgeBase,
  type AdvisorProposalCardResponse,
  type AgentExecuteResponse,
  type AgentHistoryItem,
  type AgentPlanResponse,
  type BattleCardResponse,
  type CallRoleplayResponse,
  type CrmSyncPreferenceCandidate,
  type CrmSyncPreviewResponse,
  type KnowledgeStatusResponse,
  type RagCitationItem,
  type ReAiDealCopilot,
  type ReAiProposalResult,
  type ReOpportunitySummary,
  type RePurchaseSituation,
  type ReplyCopilotResponse
} from "../../api";

// ============================================================================
// 1. 认证与权限 Hook
// ============================================================================

export function useCustomerAuth() {
  const query = useQuery<AuthCurrentUser>({
    queryKey: queryKeys.auth.currentUser(),
    queryFn: fetchCurrentUser,
    enabled: Boolean(getAuthBridge().getAccessToken()),
    staleTime: 60_000,
    retry: false
  });

  const currentUser = query.data ?? null;
  const isSuperAdmin = useMemo(() => {
    if (!currentUser) return false;
    return isSuperAdminSubject(currentUser);
  }, [currentUser]);

  const hasPermission = (code?: string): boolean => {
    if (!code) return true;
    if (!currentUser) return false;
    if (isSuperAdmin) return true;
    return subjectHasPermission(currentUser, code);
  };

  const isCompanyAdmin = useMemo(
    () => isSuperAdmin || hasPermission("biz_real_estate:governance"),
    [currentUser, isSuperAdmin]
  );

  const isTeamManager = useMemo(
    () =>
      isCompanyAdmin ||
      hasPermission("biz_real_estate:manage") ||
      hasPermission("biz_real_estate:assign") ||
      hasPermission("biz_real_estate:lead_dispatch"),
    [isCompanyAdmin, currentUser, isSuperAdmin]
  );

  return {
    currentUser,
    loading: query.isLoading,
    isSuperAdmin,
    isCompanyAdmin,
    isTeamManager,
    hasPermission
  };
}

// ============================================================================
// 2. 展示格式化工具 (1:1 复刻 display-format.ts)
// ============================================================================

const COMMON_ENUM_LABELS: Record<string, string> = {
  ENABLED: "已启用",
  DISABLED: "已停用",
  ACTIVE: "正常",
  INACTIVE: "已停用",
  COMPLETED: "已完成",
  SUCCESS: "成功",
  FAILED: "失败",
  PENDING: "待处理",
  PROCESSING: "处理中",
  QUEUED: "排队中",
  CANCELLED: "已取消",
  APPROVED: "已通过",
  REJECTED: "已驳回",
  EXPIRED: "已过期",
  REFERRAL: "转介绍",
  ONLINE_AD: "线上推广",
  WALK_IN: "自然到访",
  EXHIBITION: "展会活动",
  PHONE: "电话咨询",
  COLD_CALL: "电话拓展",
  CALL: "电话",
  VISIT: "上门拜访",
  EMAIL: "邮件",
  INVITATION: "邀约",
  APPOINTMENT: "带看",
  HANDOVER: "交接",
  CHANNEL: "渠道报备",
  SELF_DEV: "顾问自拓",
  SELF_DEVELOPED: "顾问自拓",
  COMPANY_ASSIGNED: "公司资源",
  POOL: "公海认领",
  ASSIGN: "公司派单",
  TRANSFER: "离职/协作交接",
  UNKNOWN: "来源待确认",
  LAYOUT: "户型格局",
  BEDROOMS: "居室需求",
  PRODUCT_TYPE: "产品业态",
  AREA_MIN: "最小面积",
  AREA_MAX: "最大面积",
  CUSTOM: "自定义诉求",
  BUDGET: "预算范围",
  FLOOR: "楼层要求",
  ORIENTATION: "朝向采光",
  LOCATION: "区域地段",
  SCHOOL: "学区教育",
  TRANSPORT: "轨道交通",
  ENVIRONMENT: "社区环境",
  PARKING: "车位配套",
  DECORATION: "装修标准",
  DELIVERY: "交房时间",
  SAME_PERSON: "同一客户",
  SAME_FAMILY: "同家庭成员",
  SEPARATE: "独立客户",
  RESIDENT: "同住长辈",
  PAYER: "出资人",
  DECISION_MAKER: "核心决策人",
  SPOUSE: "配偶",
  PRIMARY: "主联系人",
  BUYER: "主购房人",
  MERGED: "已合并",
  UNMERGED: "已拆档",
  REVERTED: "已拆回"
};

export function formatEnumLabel(value?: string | null): string {
  if (!value) return "-";
  return COMMON_ENUM_LABELS[value] ?? COMMON_ENUM_LABELS[value.toUpperCase()] ?? value;
}

export function maskPhone(phone?: string | null): string {
  if (!phone) return "";
  const clean = String(phone).trim();
  if (/^\d{11}$/.test(clean)) {
    return `${clean.slice(0, 3)}****${clean.slice(7)}`;
  }
  if (clean.length >= 7) {
    return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
  }
  return clean;
}

export function formatLocalDateTime(value?: string | number | Date | null, withSeconds = true): string {
  if (value === undefined || value === null || value === "") return "-";
  const fmt = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return withSeconds ? `${base}:${pad(d.getSeconds())}` : base;
  };
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "-" : fmt(value);
  }
  const raw = String(value).trim();
  if (!raw) return "-";
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return fmt(parsed);
  }
  const normalized = raw.replace("T", " ").replace(/\.\d+$/, "");
  return withSeconds ? normalized.slice(0, 19) : normalized.slice(0, 16);
}

export function formatDurationZh(sec?: number | null): string {
  if (!sec || sec <= 0) return "0秒";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

export async function copyTextWithToast(text: string, successMsg = "已复制到剪贴板"): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast.success(successMsg);
  } catch {
    toast.info(text);
  }
}

export function fmtWanCompact(n?: number | null): string {
  if (n == null || n <= 0) return "-";
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return `${Math.round(n)}元`;
}

// ============================================================================
// 3. ReTablePager + useClientPagination (1:1 复刻)
// ============================================================================

export function useClientPagination<T>(source: T[], defaultSize = 20) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(defaultSize);
  const total = source.length;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(total / Math.max(1, size)));
    if (page > maxPage) {
      setPage(maxPage);
    }
  }, [total, size, page]);

  const pagedRows = useMemo(() => {
    const start = (page - 1) * size;
    return source.slice(start, start + size);
  }, [source, page, size]);

  const reset = () => setPage(1);

  return { page, setPage, size, setSize, total, pagedRows, reset };
}

export interface ReTablePagerProps {
  total: number;
  page: number;
  size: number;
  pageSizes?: number[];
  hideWhenEmpty?: boolean;
  onPageChange: (page: number) => void;
  onSizeChange: (size: number) => void;
  onChange?: (payload: { page: number; size: number }) => void;
}

export function ReTablePager({
  total,
  page,
  size,
  pageSizes = [10, 20, 50, 100],
  hideWhenEmpty = true,
  onPageChange,
  onSizeChange,
  onChange
}: ReTablePagerProps) {
  const [jumpInput, setJumpInput] = useState("");
  if (hideWhenEmpty && total <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, size)));

  const goPage = (next: number) => {
    const clamped = Math.max(1, Math.min(totalPages, next));
    if (clamped === page) return;
    onPageChange(clamped);
    onChange?.({ page: clamped, size });
  };

  const changeSize = (nextSize: number) => {
    onSizeChange(nextSize);
    onPageChange(1);
    onChange?.({ page: 1, size: nextSize });
  };

  const pageNumbers: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, start + 4);
  for (let i = Math.max(1, end - 4); i <= end; i++) {
    pageNumbers.push(i);
  }

  return (
    <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle pt-3 text-xs text-fg-secondary">
      <span className="tabular-nums text-fg-muted">共 {total} 条</span>
      <div className="w-[96px]">
        <Select
          size="sm"
          value={String(size)}
          onValueChange={(v) => changeSize(Number(v))}
          options={pageSizes.map((s) => ({ value: String(s), label: `${s} 条/页` }))}
        />
      </div>
      <div className="inline-flex items-center gap-1">
        <Button variant="outline" size="iconSm" disabled={page <= 1} onClick={() => goPage(page - 1)} aria-label="上一页">
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        {pageNumbers.map((num) => (
          <Button
            key={num}
            variant={num === page ? "primary" : "outline"}
            size="xs"
            className="min-w-[28px] px-1.5 tabular-nums"
            onClick={() => goPage(num)}
          >
            {num}
          </Button>
        ))}
        <Button
          variant="outline"
          size="iconSm"
          disabled={page >= totalPages}
          onClick={() => goPage(page + 1)}
          aria-label="下一页"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="inline-flex items-center gap-1">
        <span className="text-fg-muted">前往</span>
        <input
          type="number"
          min={1}
          max={totalPages}
          value={jumpInput}
          onChange={(e) => setJumpInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && jumpInput.trim()) {
              goPage(Number(jumpInput));
              setJumpInput("");
            }
          }}
          onBlur={() => {
            if (jumpInput.trim()) {
              goPage(Number(jumpInput));
              setJumpInput("");
            }
          }}
          className="h-7 w-12 rounded-md border border-line bg-surface px-1.5 text-center text-xs tabular-nums text-fg focus:border-brand focus:outline-none"
        />
        <span className="text-fg-muted">页</span>
      </div>
    </div>
  );
}

// ============================================================================
// 4. ReMoneyInput (1:1 复刻 ReMoneyInput.vue)
// ============================================================================

export interface QuickStepOption {
  label: string;
  deltaYuan: number;
}

const DEFAULT_MONEY_STEPS: QuickStepOption[] = [
  { label: "+1万", deltaYuan: 10000 },
  { label: "+10万", deltaYuan: 100000 },
  { label: "+100万", deltaYuan: 1000000 }
];

export function ReMoneyInput({
  value,
  onChange,
  placeholder = "请输入精确金额(元)",
  min = 0,
  precision = 0,
  steps = DEFAULT_MONEY_STEPS
}: {
  value?: number;
  onChange: (val: number | undefined) => void;
  placeholder?: string;
  min?: number;
  precision?: number;
  steps?: QuickStepOption[];
}) {
  const [inputUnit, setInputUnit] = useState<"YUAN" | "WAN">("YUAN");

  const displayVal = useMemo(() => {
    if (value === undefined || value === null || Number.isNaN(value)) return "";
    return inputUnit === "WAN" ? String(Number((value / 10000).toFixed(4))) : String(value);
  }, [value, inputUnit]);

  const handleRawChange = (raw: string) => {
    if (!raw.trim()) {
      onChange(undefined);
      return;
    }
    const v = Number(raw);
    if (Number.isNaN(v)) return;
    if (inputUnit === "WAN") {
      onChange(Math.max(min, Math.round(v * 10000)));
    } else {
      onChange(Math.max(min, precision > 0 ? Number(v.toFixed(precision)) : Math.round(v)));
    }
  };

  const wanHint = useMemo(() => {
    if (value === undefined || value === null || value === 0) return "0 元";
    const exact = value.toLocaleString("zh-CN", { maximumFractionDigits: precision });
    if (Math.abs(value) >= 10000) {
      const wan = Number((value / 10000).toFixed(4));
      return `¥${exact} 元（约 ${wan} 万）`;
    }
    return `¥${exact} 元`;
  }, [value, precision]);

  const applyDelta = (deltaYuan: number) => {
    const base = value ?? 0;
    onChange(Math.max(min, base + deltaYuan));
  };

  return (
    <div className="w-full">
      <div className="flex w-full items-center gap-1.5">
        <Input
          type="number"
          min={inputUnit === "WAN" ? min / 10000 : min}
          step={inputUnit === "WAN" ? 1 : 1000}
          value={displayVal}
          onChange={(e) => handleRawChange(e.target.value)}
          placeholder={inputUnit === "WAN" ? "按万元快速换算(可精确到元)" : placeholder}
          className="flex-1 tabular-nums"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 text-xs"
          onClick={() => setInputUnit((u) => (u === "YUAN" ? "WAN" : "YUAN"))}
        >
          {inputUnit === "YUAN" ? "元 ⇄ 万" : "万 ⇄ 元"}
        </Button>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 leading-tight">
        <span className="text-xs tabular-nums text-fg-secondary">{wanHint}</span>
        <div className="flex gap-1">
          {steps.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => applyDelta(s.deltaYuan)}
              className="cursor-pointer rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] text-fg-secondary transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand-text"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. StarRating (1-5 星意向评星，替代 el-rate)
// ============================================================================

export function StarRating({
  value,
  onChange,
  max = 5
}: {
  value: number;
  onChange: (val: number) => void;
  max?: number;
}) {
  return (
    <div className="inline-flex items-center gap-1" role="radiogroup" aria-label="意向星级">
      {Array.from({ length: max }, (_, idx) => {
        const star = idx + 1;
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            className="cursor-pointer p-0.5 transition-transform hover:scale-110"
            aria-label={`${star} 星`}
          >
            <Star
              className={cn(
                "h-4 w-4 transition-colors",
                active ? "fill-amber-400 text-amber-400" : "text-slate-300 hover:text-amber-300"
              )}
            />
          </button>
        );
      })}
      <span className="ml-1 text-xs tabular-nums text-fg-muted">{value} / {max}</span>
    </div>
  );
}

// ============================================================================
// 6. PromptModal (替代 ElMessageBox.prompt)
// ============================================================================

export interface PromptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  defaultValue?: string;
  placeholder?: string;
  inputType?: "text" | "password" | "textarea";
  pattern?: RegExp;
  patternError?: string;
  confirmLabel?: string;
  loading?: boolean;
  onConfirm: (value: string) => void | Promise<void>;
}

export function PromptModal({
  open,
  onOpenChange,
  title,
  description,
  defaultValue = "",
  placeholder,
  inputType = "text",
  pattern,
  patternError = "格式不符合要求",
  confirmLabel = "确认",
  loading = false,
  onConfirm
}: PromptModalProps) {
  const [val, setVal] = useState(defaultValue);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (open) {
      setVal(defaultValue);
      setErr("");
    }
  }, [open, defaultValue]);

  const handleSubmit = async () => {
    if (pattern && !pattern.test(val)) {
      setErr(patternError);
      return;
    }
    setErr("");
    await onConfirm(val);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      maxWidth="440px"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            取消
          </Button>
          <Button variant="primary" loading={loading} onClick={() => void handleSubmit()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {inputType === "textarea" ? (
          <Textarea rows={3} value={val} onChange={(e) => setVal(e.target.value)} placeholder={placeholder} />
        ) : (
          <Input
            type={inputType}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder={placeholder}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSubmit();
            }}
          />
        )}
        {err && <p className="text-xs text-danger">{err}</p>}
      </div>
    </ModalDialog>
  );
}

// ============================================================================
// 7. CustomerSituationPane (1:1 复刻 RealEstateV13Panel mode="situation")
// ============================================================================

export function CustomerSituationPane({
  defaultOpportunityId,
  opportunities
}: {
  defaultOpportunityId?: number;
  opportunities: ReOpportunitySummary[];
}) {
  const [activeOppId, setActiveOppId] = useState<number | undefined>(defaultOpportunityId);
  const [situation, setSituation] = useState<RePurchaseSituation | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (defaultOpportunityId) {
      setActiveOppId(defaultOpportunityId);
    }
  }, [defaultOpportunityId]);

  const loadSituation = async (oppId = activeOppId ?? defaultOpportunityId) => {
    if (!oppId) {
      setSituation(null);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const res = await getRePurchaseSituation(oppId);
      setSituation(res);
    } catch (e) {
      setLoadError(extractApiErrorMessage(e, "读取购房情况汇总失败，请点击重试"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSituation(activeOppId ?? defaultOpportunityId);
  }, [activeOppId, defaultOpportunityId]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-[260px]">
          <Select
            size="sm"
            value={activeOppId ? String(activeOppId) : "__NONE__"}
            onValueChange={(v) => setActiveOppId(v === "__NONE__" ? undefined : Number(v))}
            placeholder="选择客户购房档案"
            options={[
              { value: "__NONE__", label: "请选择客户购房档案" },
              ...opportunities.map((o) => ({
                value: String(o.id),
                label: `${o.opportunityCode} · ${o.title}`
              }))
            ]}
          />
        </div>
        <Button size="xs" variant="outline" loading={loading} onClick={() => void loadSituation()}>
          <RefreshCw className="h-3.5 w-3.5" />
          刷新
        </Button>
      </div>

      {loadError && (
        <InlineAlert tone="danger" title={loadError}>
          <Button variant="link" size="xs" onClick={() => void loadSituation()}>
            重新加载
          </Button>
        </InlineAlert>
      )}

      <SurfaceCard>
        <div className="mb-3 text-sm font-semibold text-fg">家庭购房诉求</div>
        {situation ? (
          <div className="flex flex-col gap-3 text-xs">
            {situation.summaryRestricted ? (
              <InlineAlert tone="warning" title="仅摘要：已隐藏详细家庭成员与客户原话" />
            ) : (
              <>
                <p className="text-[13px] text-fg-secondary">
                  共同目标：{situation.jointGoals.join("；") || "待补充"} ｜ 待核实：{situation.blockers.join("；") || "无"}
                </p>
                {(situation.memberRequirements.length > 0 || situation.recordingEvidence.length > 0) && (
                  <ul className="list-disc space-y-1.5 pl-5 text-fg">
                    {situation.memberRequirements.map((req, idx) => (
                      <li key={idx}>{req}</li>
                    ))}
                    {situation.recordingEvidence.map((item) => (
                      <li key={`${item.recordingId}-${item.startSec}-${item.endSec}`}>
                        <span>
                          {item.speaker} · {item.unitLabel || "本次带看"} · {item.value || item.quote}{" "}
                        </span>
                        <Link
                          to={`/apps/real_estate/visits/recordings/${situation.opportunityId}?visitId=${item.visitId}&recordingId=${item.recordingId}&second=${item.startSec}`}
                          className="font-medium text-brand-text hover:underline"
                        >
                          回听 {item.startSec}–{item.endSec} 秒
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            {situation.statementConflicts.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                      <th className="w-[110px] px-3 py-2 font-medium">冲突主题</th>
                      <th className="px-3 py-2 font-medium">此前说法</th>
                      <th className="px-3 py-2 font-medium">最新说法</th>
                    </tr>
                  </thead>
                  <tbody>
                    {situation.statementConflicts.map((c, idx) => (
                      <tr key={idx} className="border-b border-line-subtle last:border-b-0">
                        <td className="px-3 py-2 font-medium text-fg">{c.topic}</td>
                        <td className="px-3 py-2 text-fg-secondary">{c.priorStatement}</td>
                        <td className="px-3 py-2 text-fg">{c.latestStatement}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <EmptyState title="选择客户后查看家庭共同目标与待核对的分歧" />
        )}
      </SurfaceCard>
    </div>
  );
}

// ============================================================================
// 8. CustomerDealCopilotDrawer (1:1 复刻 ReAiDealCopilotDrawer.vue)
// ============================================================================

export function CustomerDealCopilotDrawer({
  open,
  onOpenChange,
  opportunityId,
  opportunityTitle
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunityId?: number | null;
  opportunityTitle?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ReAiDealCopilot | null>(null);
  const [errorText, setErrorText] = useState("");

  const runCopilot = async (id = opportunityId) => {
    if (!id) return;
    setLoading(true);
    setErrorText("");
    try {
      const res = await generateReDealCopilot(id);
      setData(res);
    } catch (e) {
      setErrorText(extractApiErrorMessage(e, "生成 AI 签单诊断失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && opportunityId) {
      if (data?.opportunityId !== opportunityId) setData(null);
      void runCopilot(opportunityId);
    }
  }, [open, opportunityId]);

  const tempTone =
    data?.temperature === "HOT"
      ? { label: "高意向 · 建议推进签约", tone: "success" as const }
      : data?.temperature === "WARM"
        ? { label: "稳步升温 · 重点推进", tone: "primary" as const }
        : data?.temperature === "AT_RISK"
          ? { label: "流失风险 · 需重点回访", tone: "danger" as const }
          : { label: "低活跃度 · 建议重新触达", tone: "warning" as const };

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="680px"
      title={
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand" />
          <span>AI 签单副驾驶 · {opportunityTitle || data?.opportunityTitle || "客户商机"}</span>
        </div>
      }
      footer={
        <Button variant="outline" size="sm" loading={loading} onClick={() => void runCopilot()}>
          <RefreshCw className="h-3.5 w-3.5" />
          重新诊断
        </Button>
      }
    >
      <div className="flex min-h-[260px] flex-col gap-3.5">
        {errorText && <InlineAlert tone="danger" title={errorText} />}

        {loading && !data && (
          <div className="py-12 text-center text-xs text-fg-muted">正在生成 AI 签单副驾驶深度诊断…</div>
        )}

        {data && (
          <>
            <section className="flex flex-wrap items-center gap-4 rounded-xl border border-brand-border bg-gradient-to-br from-blue-50/70 to-sky-50/70 p-4">
              <div className="flex h-[84px] w-[84px] shrink-0 flex-col items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-sky-600 text-white shadow-md">
                <span className="text-2xl font-extrabold leading-tight tabular-nums">{data.winProbability}%</span>
                <span className="text-[10px] opacity-90">预测赢单率</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <StatusBadge tone={tempTone.tone}>{tempTone.label}</StatusBadge>
                  <StatusBadge tone="neutral">
                    {data.aiSource === "LLM" ? `大模型 · ${data.modelId}` : "实时量化推理引擎"}
                  </StatusBadge>
                </div>
                <p className="mb-2 text-[13px] text-fg">
                  <strong>下一步推进：</strong>
                  {data.nextBestAction}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.scoreDrivers.map((d) => (
                    <span
                      key={d}
                      className="rounded-full border border-line bg-white/80 px-2 py-0.5 text-[11px] text-fg-secondary"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-emerald-200 bg-gradient-to-b from-emerald-50/70 to-white p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-fg">推荐微信跟进文案</h4>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => void copyTextWithToast(data.wechatFollowUpCopy, "已复制微信跟进文案")}
                >
                  <Copy className="h-3.5 w-3.5" />
                  一键复制发微信
                </Button>
              </div>
              <p className="rounded-lg border border-dashed border-emerald-300 bg-white p-3 text-[13px] leading-relaxed text-emerald-950">
                {data.wechatFollowUpCopy}
              </p>
            </section>

            <SurfaceCard padding="md">
              <h4 className="mb-2.5 text-sm font-bold text-fg">客户真实抗性诊断（基于跟进与拒单记录）</h4>
              <div className="flex flex-col gap-2">
                {data.buyerResistances.map((r, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-[13px]">
                    <StatusBadge tone={r.severity === "HIGH" ? "danger" : r.severity === "MEDIUM" ? "warning" : "neutral"}>
                      {r.category}
                    </StatusBadge>
                    <span className="text-fg-secondary">{r.signal}</span>
                  </div>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard padding="md">
              <h4 className="mb-2.5 text-sm font-bold text-fg">异议应对参考话术</h4>
              <div className="flex flex-col gap-2.5">
                {data.objectionPlaybooks.map((p, idx) => (
                  <article key={idx} className="rounded-lg bg-surface-subtle p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px]">
                      <strong className="text-fg">
                        抗性 {idx + 1}：{p.objection}
                      </strong>
                      <Button
                        variant="link"
                        size="xs"
                        onClick={() => void copyTextWithToast(p.responseScript, "已复制化解话术")}
                      >
                        <Copy className="h-3 w-3" />
                        复制话术
                      </Button>
                    </div>
                    <p className="mb-1 text-[13px] leading-relaxed text-fg">{p.responseScript}</p>
                    <small className="text-[11px] text-fg-muted">战术目标：{p.tacticalGoal}</small>
                  </article>
                ))}
              </div>
            </SurfaceCard>

            <section className="rounded-xl border border-amber-200 bg-gradient-to-b from-amber-50/70 to-white p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-fg">
                  <UserCheck className="h-4 w-4 text-amber-600" />
                  主管陪访协谈简报
                </h4>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void copyTextWithToast(data.managerBrief.managerOpeningScript, "已复制主管切入话术")}
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制切入话术
                </Button>
              </div>
              <p className="mb-2 text-[13px] text-fg">
                <strong>客户定性：</strong>
                {data.managerBrief.buyerProfile}
              </p>
              <div className="mb-2 text-[13px] text-fg">
                <strong>需主管现场核实的盲区：</strong>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-fg-secondary">
                  {data.managerBrief.blindSpots.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
              <p className="mb-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-[13px] text-amber-950">
                {data.managerBrief.managerOpeningScript}
              </p>
              <p className="text-[13px] text-fg">
                <strong>管理干预建议：</strong>
                {data.managerBrief.recommendedIntervention}
              </p>
            </section>
          </>
        )}
      </div>
    </WorkspaceDrawer>
  );
}

// ============================================================================
// 9. CustomerProposalDialog (1:1 复刻 ReAiProposalDialog.vue)
// ============================================================================

export function CustomerProposalDialog({
  open,
  onOpenChange,
  opportunityId,
  opportunityTitle
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunityId?: number | null;
  opportunityTitle?: string;
}) {
  const [downPaymentPct, setDownPaymentPct] = useState(20);
  const [loanYears, setLoanYears] = useState(30);
  const [annualRatePct, setAnnualRatePct] = useState(3.2);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ReAiProposalResult | null>(null);

  const generate = async (id = opportunityId) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await generateReBuyerProposal(id, {
        downPaymentPct,
        loanYears,
        annualRatePct
      });
      setResult(res);
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "生成专属置业方案失败"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && opportunityId) {
      void generate(opportunityId);
    }
  }, [open, opportunityId]);

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="960px"
      title={
        <div className="inline-flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand" />
          <span>AI 专属置业对比方案一页纸 · {opportunityTitle || result?.opportunityTitle || "客户"}</span>
        </div>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-subtle px-3.5 py-2.5 text-xs">
          <label className="inline-flex items-center gap-1.5 text-fg-secondary">
            <span>首付比例 (%)</span>
            <div className="w-[88px]">
              <Select
                size="sm"
                value={String(downPaymentPct)}
                onValueChange={(v) => setDownPaymentPct(Number(v))}
                options={[
                  { value: "15", label: "15%" },
                  { value: "20", label: "20%" },
                  { value: "30", label: "30%" },
                  { value: "40", label: "40%" }
                ]}
              />
            </div>
          </label>
          <label className="inline-flex items-center gap-1.5 text-fg-secondary">
            <span>按揭年限</span>
            <div className="w-[92px]">
              <Select
                size="sm"
                value={String(loanYears)}
                onValueChange={(v) => setLoanYears(Number(v))}
                options={[
                  { value: "20", label: "20 年" },
                  { value: "25", label: "25 年" },
                  { value: "30", label: "30 年" }
                ]}
              />
            </div>
          </label>
          <label className="inline-flex items-center gap-1.5 text-fg-secondary">
            <span>参考年利率 (%)</span>
            <Input
              type="number"
              min={1.5}
              max={6.5}
              step={0.05}
              value={annualRatePct}
              onChange={(e) => setAnnualRatePct(Number(e.target.value) || 3.2)}
              className="h-8 w-[88px] tabular-nums"
            />
          </label>
          <Button variant="primary" size="xs" loading={loading} onClick={() => void generate()}>
            <RefreshCw className="h-3.5 w-3.5" />
            重新测算方案
          </Button>
          {result && (
            <Button
              variant="soft"
              size="xs"
              onClick={() =>
                void copyTextWithToast(result.wechatShareText, "已复制《专属置业方案》，可直接粘贴发送给客户微信")
              }
            >
              <Copy className="h-3.5 w-3.5" />
              一键复制发微信
            </Button>
          )}
        </div>

        {loading && !result && <div className="py-12 text-center text-xs text-fg-muted">正在生成专属置业测算方案…</div>}

        {result && (
          <>
            <section className="rounded-xl border border-brand-border bg-gradient-to-r from-blue-50/70 to-emerald-50/70 p-4">
              <h3 className="mb-1 text-[15px] font-bold text-fg">{result.headline}</h3>
              <p className="text-[13px] leading-relaxed text-fg-secondary">{result.executivePitch}</p>
            </section>

            {result.units.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-subtle text-fg-muted">
                      <th className="px-3 py-2 font-medium">项目</th>
                      <th className="px-3 py-2 font-medium">房号</th>
                      <th className="px-3 py-2 font-medium">户型</th>
                      <th className="px-3 py-2 font-medium">面积</th>
                      <th className="px-3 py-2 font-medium">总价</th>
                      <th className="px-3 py-2 font-medium">单价</th>
                      <th className="px-3 py-2 font-medium">参考首付</th>
                      <th className="px-3 py-2 font-medium">参考月供</th>
                      <th className="px-3 py-2 font-medium">核心亮点</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.units.map((u) => (
                      <tr key={u.unitId} className="border-b border-line-subtle last:border-b-0">
                        <td className="px-3 py-2 font-medium text-fg">{u.projectName}</td>
                        <td className="px-3 py-2 text-fg">{u.unitLabel}</td>
                        <td className="px-3 py-2 text-fg-secondary">{u.layoutText}</td>
                        <td className="px-3 py-2 tabular-nums text-fg-secondary">{u.areaSqm}</td>
                        <td className="px-3 py-2 font-semibold tabular-nums text-fg">{u.totalPrice}</td>
                        <td className="px-3 py-2 tabular-nums text-fg-secondary">{u.unitPricePerSqm}</td>
                        <td className="px-3 py-2 tabular-nums text-brand-text">{u.downPaymentAmount}</td>
                        <td className="px-3 py-2 tabular-nums text-fg">{u.monthlyPayment}</td>
                        <td className="px-3 py-2 text-fg-secondary">{u.pros}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="当前暂无匹配在售房源，请先在楼栋销控表录入可售房源" />
            )}

            <section className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/60 p-3.5">
              <div className="mb-2 flex items-center justify-between text-[13px] font-semibold text-emerald-900">
                <span>客户微信转发版（排版已优化）</span>
                <Button
                  variant="link"
                  size="xs"
                  onClick={() => void copyTextWithToast(result.wechatShareText, "已复制《专属置业方案》")}
                >
                  <Copy className="h-3 w-3" />
                  复制全文
                </Button>
              </div>
              <pre className="m-0 whitespace-pre-wrap font-sans text-xs leading-relaxed text-emerald-950">
                {result.wechatShareText}
              </pre>
            </section>
          </>
        )}
      </div>
    </ModalDialog>
  );
}

// ============================================================================
// 10. CustomerAdvisorToolkitDrawer (1:1 复刻 ReAdvisorAiToolkitDrawer.vue 核心6Tab)
// ============================================================================

export type AdvisorAiTab = "agent" | "battle" | "reply" | "crm" | "proposal" | "roleplay";

export function CustomerAdvisorToolkitDrawer({
  open,
  onOpenChange,
  initialTab = "battle",
  opportunityId,
  callId,
  customerName,
  onSynced
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: AdvisorAiTab;
  opportunityId?: number;
  callId?: number;
  customerName?: string;
  onSynced?: () => void;
}) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<AdvisorAiTab>(initialTab);

  // 0. Knowledge base status
  const [kbStatus, setKbStatus] = useState<KnowledgeStatusResponse | null>(null);
  const [kbSyncing, setKbSyncing] = useState(false);

  // 0B. Agent
  const [agentInput, setAgentInput] = useState("");
  const [agentPlanning, setAgentPlanning] = useState(false);
  const [agentExecuting, setAgentExecuting] = useState(false);
  const [agentPlan, setAgentPlan] = useState<AgentPlanResponse | null>(null);
  const [agentReceipt, setAgentReceipt] = useState<AgentExecuteResponse | null>(null);
  const [agentHistory, setAgentHistory] = useState<AgentHistoryItem[]>([]);
  const [voiceListening, setVoiceListening] = useState(false);
  const speechRecRef = useRef<any>(null);

  // 1. Battle Card
  const [battleLoading, setBattleLoading] = useState(false);
  const [battleData, setBattleData] = useState<BattleCardResponse | null>(null);

  // 2. Reply Copilot (SSE + Screenshot OCR)
  const [replyMode, setReplyMode] = useState<"text" | "screenshot">("text");
  const [replyScene, setReplyScene] = useState("WECHAT");
  const [replyInput, setReplyInput] = useState("");
  const [replyImageFile, setReplyImageFile] = useState<File | null>(null);
  const [replyImagePreview, setReplyImagePreview] = useState("");
  const [replyLoading, setReplyLoading] = useState(false);
  const [replyStreaming, setReplyStreaming] = useState(false);
  const [replyStreamStage, setReplyStreamStage] = useState("");
  const [replyStreamText, setReplyStreamText] = useState("");
  const [replyCitations, setReplyCitations] = useState<RagCitationItem[]>([]);
  const [replyData, setReplyData] = useState<ReplyCopilotResponse | null>(null);
  const replyAbortRef = useRef<AbortController | null>(null);

  // 3. Zero-typing CRM Sync
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmApplying, setCrmApplying] = useState(false);
  const [crmPreview, setCrmPreview] = useState<CrmSyncPreviewResponse | null>(null);
  const [crmForm, setCrmForm] = useState({
    budgetMin: undefined as number | undefined,
    budgetMax: undefined as number | undefined,
    downPaymentMax: undefined as number | undefined,
    monthlyPayMax: undefined as number | undefined,
    paymentMethod: "MORTGAGE",
    intentLevel: 4,
    intentBasis: "",
    blockersText: "",
    nextAction: "",
    nextActionDueAt: "",
    createWorkPlan: true,
    workPlanTitle: "",
    workPlanDate: "",
    workPlanTime: "",
    workPlanPriority: "HIGH",
    writeFollowUp: true,
    followUpSummary: "",
    preferences: [] as CrmSyncPreferenceCandidate[]
  });

  // 4. Proposal Card
  const [propLoading, setPropLoading] = useState(false);
  const [propForm, setPropForm] = useState({ downPaymentPct: 20, loanYears: 30, annualRatePct: 3.15 });
  const [propData, setPropData] = useState<AdvisorProposalCardResponse | null>(null);

  // 5. Real Call Roleplay
  const [rpLoading, setRpLoading] = useState(false);
  const [rpData, setRpData] = useState<CallRoleplayResponse | null>(null);
  const [rpInput, setRpInput] = useState("");

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      void getReKnowledgeStatus().then(setKbStatus).catch(() => {});
    } else {
      replyAbortRef.current?.abort();
      replyAbortRef.current = null;
    }
  }, [open, initialTab]);

  useEffect(() => {
    return () => {
      replyAbortRef.current?.abort();
      if (replyImagePreview) URL.revokeObjectURL(replyImagePreview);
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, [replyImagePreview]);

  const loadBattleCard = async (refresh = false) => {
    if (!opportunityId) return;
    setBattleLoading(true);
    try {
      setBattleData(await getAdvisorBattleCard(opportunityId, refresh));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "加载30秒战前简报失败"));
    } finally {
      setBattleLoading(false);
    }
  };

  const loadCrmPreview = async () => {
    if (!opportunityId) return;
    setCrmLoading(true);
    try {
      const res = await previewAdvisorCrmSync(opportunityId);
      setCrmPreview(res);
      setCrmForm({
        budgetMin: res.suggestedBudgetMin ?? res.currentBudgetMin,
        budgetMax: res.suggestedBudgetMax ?? res.currentBudgetMax,
        downPaymentMax: res.suggestedDownPaymentMax,
        monthlyPayMax: res.suggestedMonthlyPayMax,
        paymentMethod: res.suggestedPaymentMethod || "MORTGAGE",
        intentLevel: res.suggestedIntentLevel || 3,
        intentBasis: res.suggestedIntentBasis || "",
        blockersText: res.suggestedBlockersText || "",
        nextAction: res.suggestedNextAction || "",
        nextActionDueAt: res.suggestedNextActionDueAt || "",
        createWorkPlan: true,
        workPlanTitle: res.suggestedWorkPlan?.title || "",
        workPlanDate: res.suggestedWorkPlan?.planDate || "",
        workPlanTime: res.suggestedWorkPlan?.scheduledStartAt || "",
        workPlanPriority: res.suggestedWorkPlan?.priority || "HIGH",
        writeFollowUp: true,
        followUpSummary: res.suggestedFollowUpSummary || "",
        preferences: (res.newPreferences || []).map((p) => ({ ...p }))
      });
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "提取 CRM 自动回写建议失败"));
    } finally {
      setCrmLoading(false);
    }
  };

  const loadProposalCard = async () => {
    if (!opportunityId) return;
    setPropLoading(true);
    try {
      setPropData(await generateAdvisorProposalCard(opportunityId, { ...propForm }));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "生成专属算价方案卡失败"));
    } finally {
      setPropLoading(false);
    }
  };

  const startRealRoleplay = async () => {
    setRpLoading(true);
    setRpData(null);
    setRpInput("");
    try {
      setRpData(await runAdvisorCallRoleplay({ callId, opportunityId }));
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "启动真实客户对练失败"));
    } finally {
      setRpLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (activeTab === "battle" && opportunityId) void loadBattleCard(false);
    else if (activeTab === "crm" && opportunityId) void loadCrmPreview();
    else if (activeTab === "proposal" && opportunityId) void loadProposalCard();
    else if (activeTab === "roleplay" && (callId || opportunityId) && !rpData) void startRealRoleplay();
    else if (activeTab === "agent") void listAdvisorAgentHistory().then(setAgentHistory).catch(() => {});
  }, [open, activeTab, opportunityId, callId]);

  const handleSyncKb = async () => {
    setKbSyncing(true);
    try {
      const res = await syncReKnowledgeBase();
      setKbStatus(res);
      toast.success(res.message || "房产政策与话术知识库已同步");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "同步知识库失败"));
    } finally {
      setKbSyncing(false);
    }
  };

  const runReplyCopilot = async () => {
    replyAbortRef.current?.abort();
    if (replyMode === "screenshot") {
      if (!replyImageFile) {
        toast.warning("请先上传客户发来的微信截图");
        return;
      }
      setReplyLoading(true);
      try {
        const fd = new FormData();
        fd.append("file", replyImageFile);
        if (opportunityId) fd.append("opportunityId", String(opportunityId));
        fd.append("scene", replyScene);
        const res = await runAdvisorReplyCopilotScreenshot(fd);
        setReplyData(res);
        setReplyCitations(res?.ragCitations || []);
      } catch (e) {
        toast.error(extractApiErrorMessage(e, "生成秒回建议失败"));
      } finally {
        setReplyLoading(false);
      }
      return;
    }

    if (!replyInput.trim()) {
      toast.warning("请粘贴或输入客户刚刚发来的原话");
      return;
    }
    setReplyStreaming(true);
    setReplyLoading(true);
    setReplyStreamStage("正在连接 AI 流式引擎并检索企业房产知识库…");
    setReplyStreamText("");
    setReplyCitations([]);
    setReplyData(null);
    const controller = new AbortController();
    replyAbortRef.current = controller;
    try {
      await streamAdvisorReplyCopilot(
        { opportunityId, customerMessage: replyInput.trim(), scene: replyScene },
        {
          onStatus: (p) => {
            if (p?.message) setReplyStreamStage(p.message);
          },
          onCitations: (p) => setReplyCitations((p?.citations || []) as RagCitationItem[]),
          onDelta: (chunk) => setReplyStreamText((prev) => prev + chunk),
          onResult: (res) => {
            setReplyData(res);
            if (res?.ragCitations?.length) setReplyCitations(res.ragCitations);
          },
          onError: (msg) => toast.error(msg || "流式生成中断"),
          onDone: () => setReplyStreamStage("")
        },
        controller.signal
      );
    } catch (e: any) {
      if (e?.name !== "AbortError") toast.error(extractApiErrorMessage(e, "流式生成回复失败"));
    } finally {
      setReplyStreaming(false);
      setReplyLoading(false);
      replyAbortRef.current = null;
    }
  };

  const submitCrmSync = async () => {
    if (!opportunityId) return;
    setCrmApplying(true);
    try {
      const res = await applyAdvisorCrmSync(opportunityId, {
        budgetMin: crmForm.budgetMin ?? null,
        budgetMax: crmForm.budgetMax ?? null,
        downPaymentMax: crmForm.downPaymentMax ?? null,
        monthlyPayMax: crmForm.monthlyPayMax ?? null,
        paymentMethod: crmForm.paymentMethod,
        intentLevel: crmForm.intentLevel,
        intentBasis: crmForm.intentBasis,
        blockersText: crmForm.blockersText,
        competingProjects: crmPreview?.suggestedCompetingProjects || [],
        nextAction: crmForm.nextAction,
        nextActionDueAt: crmForm.nextActionDueAt,
        preferences: crmForm.preferences,
        createWorkPlan: crmForm.createWorkPlan,
        workPlan: {
          title: crmForm.workPlanTitle,
          taskType: crmPreview?.suggestedWorkPlan?.taskType || "FOLLOW_UP",
          planDate: crmForm.workPlanDate,
          scheduledStartAt: crmForm.workPlanTime,
          priority: crmForm.workPlanPriority
        },
        writeFollowUp: crmForm.writeFollowUp,
        followUpSummary: crmForm.followUpSummary
      });
      toast.success(res.message);
      onSynced?.();
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "回写 CRM 失败"));
    } finally {
      setCrmApplying(false);
    }
  };

  const sendRoleplayTurn = async () => {
    if (!rpInput.trim()) {
      toast.warning("请输入你的模拟回复话术");
      return;
    }
    setRpLoading(true);
    try {
      const res = await runAdvisorCallRoleplay({
        callId,
        opportunityId,
        sessionId: rpData?.sessionId,
        advisorReply: rpInput.trim()
      });
      setRpData(res);
      setRpInput("");
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "提交对练回复失败"));
    } finally {
      setRpLoading(false);
    }
  };

  const toggleVoice = () => {
    const SpeechCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechCtor) {
      toast.info("当前浏览器不支持网页语音识别，可直接打字输入");
      return;
    }
    if (voiceListening && speechRecRef.current) {
      speechRecRef.current.stop();
      setVoiceListening(false);
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = "zh-CN";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || "";
      if (transcript) setAgentInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => setVoiceListening(false);
    speechRecRef.current = rec;
    setVoiceListening(true);
    rec.start();
  };

  const runAgentPlan = async () => {
    if (!agentInput.trim()) {
      toast.warning("请输入一句话业务指令");
      return;
    }
    setAgentPlanning(true);
    setAgentReceipt(null);
    try {
      const plan = await planAdvisorAgent({ instruction: agentInput.trim(), opportunityId });
      setAgentPlan(plan);
      void listAdvisorAgentHistory().then(setAgentHistory).catch(() => {});
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "解析 AI 代办指令失败"));
    } finally {
      setAgentPlanning(false);
    }
  };

  const runAgentExecute = async () => {
    if (!agentPlan) return;
    if (!agentPlan.actions.some((a) => a.selected)) {
      toast.warning("请至少勾选一项要执行的动作");
      return;
    }
    setAgentExecuting(true);
    try {
      const res = await executeAdvisorAgent({
        planId: agentPlan.planId,
        opportunityId: agentPlan.resolvedOpportunityId ?? opportunityId,
        actions: agentPlan.actions.map((a) => ({
          actionId: a.actionId,
          toolType: a.toolType,
          selected: a.selected,
          params: a.params
        }))
      });
      setAgentReceipt(res);
      toast.success(res.summary);
      onSynced?.();
      void listAdvisorAgentHistory().then(setAgentHistory).catch(() => {});
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "执行 AI 代办失败"));
    } finally {
      setAgentExecuting(false);
    }
  };

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      width="760px"
      title={`顾问 AI 实战副驾驶${customerName ? ` · ${customerName}` : ""}`}
      subtitle={
        kbStatus
          ? `企业知识库：${kbStatus.ready ? `已就绪 (${kbStatus.docCount}篇 / ${kbStatus.chunkCount}切片)` : "待同步"}`
          : undefined
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedTabs
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: "battle", label: "跟进速览" },
              { value: "reply", label: "话术助手" },
              { value: "crm", label: "零打字回写CRM" },
              { value: "proposal", label: "算价方案卡" },
              { value: "roleplay", label: "真实客户对练" },
              { value: "agent", label: "一句话代办" }
            ]}
          />
          <Button variant="outline" size="xs" loading={kbSyncing} onClick={() => void handleSyncKb()}>
            <RefreshCw className="h-3 w-3" />
            同步知识库
          </Button>
        </div>

        {/* Tab 1: Battle Card */}
        {activeTab === "battle" && (
          <div className="flex flex-col gap-3">
            {!opportunityId ? (
              <EmptyState title="请先选择具体客户" description="从客户档案或录音剖析中心进入即可生成 30 秒战前简报" />
            ) : (
              <>
                <div className="flex justify-end">
                  <Button variant="primary" size="xs" loading={battleLoading} onClick={() => void loadBattleCard(true)}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    刷新战前简报
                  </Button>
                </div>
                {battleData ? (
                  <div className="flex flex-col gap-3 text-xs">
                    <InlineAlert tone="info" title={`${battleData.customerName} · 预计成交胜率 ${battleData.winProbabilityPct}%`}>
                      {battleData.oneLineStatus}
                      {battleData.lastStuckPoint ? `（上次卡点：${battleData.lastStuckPoint}）` : ""}
                    </InlineAlert>
                    {battleData.openingHook && (
                      <SurfaceCard padding="sm">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="font-semibold text-fg">黄金开场白</span>
                          <Button variant="link" size="xs" onClick={() => void copyTextWithToast(battleData.openingHook, "开场白已复制")}>
                            复制
                          </Button>
                        </div>
                        <p className="text-fg-secondary leading-relaxed">{battleData.openingHook}</p>
                      </SurfaceCard>
                    )}
                    {battleData.decisionMakers?.length > 0 && (
                      <SurfaceCard padding="sm">
                        <div className="mb-2 font-semibold text-fg">家庭决策人拆解</div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {battleData.decisionMakers.map((m, i) => (
                            <div key={i} className="rounded-lg border border-line bg-surface-subtle p-2.5">
                              <div className="mb-1 flex items-center justify-between">
                                <strong className="text-fg">{m.roleName}</strong>
                                <StatusBadge tone={m.stance.includes("支持") ? "success" : "warning"}>{m.stance}</StatusBadge>
                              </div>
                              <div className="text-fg-secondary">关注：{m.keyFocus}</div>
                              <div className="text-fg-muted">顾虑：{m.fearPoint}</div>
                            </div>
                          ))}
                        </div>
                      </SurfaceCard>
                    )}
                    {battleData.threeMustAskQuestions?.length > 0 && (
                      <SurfaceCard padding="sm">
                        <div className="mb-1 font-semibold text-fg">本次必问 3 个问题</div>
                        <ol className="list-decimal space-y-1 pl-4 text-fg-secondary">
                          {battleData.threeMustAskQuestions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ol>
                      </SurfaceCard>
                    )}
                    {battleData.redLinesDoNotMention?.length > 0 && (
                      <SurfaceCard padding="sm" className="border-danger-border bg-danger-soft/40">
                        <div className="mb-1 font-semibold text-danger">千万别踩的雷区红线</div>
                        <ul className="list-disc space-y-1 pl-4 text-fg-secondary">
                          {battleData.redLinesDoNotMention.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </SurfaceCard>
                    )}
                    {battleData.recommendedUnits?.length > 0 && (
                      <SurfaceCard padding="sm">
                        <div className="mb-1.5 font-semibold text-fg">优先力推房源</div>
                        <div className="flex flex-col gap-1.5">
                          {battleData.recommendedUnits.map((u) => (
                            <div key={u.unitId} className="rounded-lg border border-line bg-surface-subtle px-2.5 py-2">
                              <div className="font-semibold text-fg">
                                {u.projectName} · {u.unitLabel} ({u.layoutText} · {fmtWanCompact(u.totalPrice)})
                              </div>
                              <div className="text-fg-secondary">{u.pitchReason}</div>
                            </div>
                          ))}
                        </div>
                      </SurfaceCard>
                    )}
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-fg-muted">
                    {battleLoading ? "正在生成战前简报…" : "暂无简报数据"}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 2: Reply Copilot */}
        {activeTab === "reply" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedTabs
                size="sm"
                value={replyMode}
                onChange={setReplyMode}
                options={[
                  { value: "text", label: "粘贴客户原话（SSE 流式）" },
                  { value: "screenshot", label: "上传微信截图识图" }
                ]}
              />
              <div className="w-[130px]">
                <Select
                  size="sm"
                  value={replyScene}
                  onValueChange={setReplyScene}
                  options={[
                    { value: "WECHAT", label: "微信聊天" },
                    { value: "PHONE", label: "电话沟通" },
                    { value: "ONSITE", label: "案场面谈" }
                  ]}
                />
              </div>
            </div>

            {replyMode === "text" ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "隔壁盘同面积便宜30万，你们凭啥这么贵？",
                    "现在首套首付最低多少？118平契税交几个点？",
                    "5号楼靠主路晚上会不会太吵？我回家跟老婆商量下。"
                  ].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setReplyInput(s)}
                      className="cursor-pointer rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-[11px] text-fg-secondary hover:border-brand hover:text-brand-text"
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <Textarea
                  rows={3}
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  placeholder="粘贴客户刚刚发来的微信原话或抗性问题…"
                />
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand-text hover:bg-brand/15">
                  <ImageIcon className="h-3.5 w-3.5" />
                  选择微信截图
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setReplyImageFile(f);
                      if (replyImagePreview) URL.revokeObjectURL(replyImagePreview);
                      setReplyImagePreview(f ? URL.createObjectURL(f) : "");
                    }}
                  />
                </label>
                {replyImagePreview && (
                  <img src={replyImagePreview} alt="微信截图预览" className="max-h-48 rounded-lg border border-line object-contain" />
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-fg-muted">{replyStreamStage || "支持实时流式生成 + 企业 RAG 政策溯源"}</span>
              <div className="flex gap-2">
                {replyStreaming && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      replyAbortRef.current?.abort();
                      setReplyStreaming(false);
                      setReplyLoading(false);
                    }}
                  >
                    停止生成
                  </Button>
                )}
                <Button variant="primary" size="xs" loading={replyLoading} onClick={() => void runReplyCopilot()}>
                  <Send className="h-3.5 w-3.5" />
                  生成高情商回复
                </Button>
              </div>
            </div>

            {replyStreamText && !replyData && (
              <SurfaceCard padding="sm">
                <div
                  className="prose-sm text-xs leading-relaxed text-fg"
                  dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(replyStreamText) }}
                />
              </SurfaceCard>
            )}

            {replyData && (
              <div className="flex flex-col gap-2.5 text-xs">
                {replyData.customerSubtext && (
                  <InlineAlert tone="info" title={`客户潜台词解读：${replyData.customerSubtext}`}>
                    {replyData.doNotSay ? `切忌这样说：${replyData.doNotSay}` : undefined}
                  </InlineAlert>
                )}
                {replyData.replies?.map((r) => (
                  <SurfaceCard key={r.styleKey} padding="sm">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge tone="primary">{r.styleLabel}</StatusBadge>
                        <span className="text-fg-muted">{r.strategyTip}</span>
                      </div>
                      <Button variant="link" size="xs" onClick={() => void copyTextWithToast(r.script, "回复话术已复制")}>
                        <Copy className="h-3 w-3" />
                        复制
                      </Button>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed text-fg">{r.script}</p>
                  </SurfaceCard>
                ))}
              </div>
            )}

            {replyCitations.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-semibold text-fg-muted">企业房产知识库 RAG 依据 ({replyCitations.length})</div>
                {replyCitations.map((c) => (
                  <div key={c.citationNo} className="rounded-lg border border-line bg-surface-subtle p-2.5 text-xs">
                    <div className="font-semibold text-brand-text">
                      [{c.citationNo}] {c.docName} · {c.sectionTitle}
                    </div>
                    <div className="mt-1 text-fg-secondary">{c.excerpt}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Zero-typing CRM Sync */}
        {activeTab === "crm" && (
          <div className="flex flex-col gap-3 text-xs">
            {!opportunityId ? (
              <EmptyState title="请先选择具体客户后再执行零打字回写" />
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-fg-muted">AI 自动从最新通话/带看录音与微信中提取结构化字段，一键回写 CRM</span>
                  <Button variant="outline" size="xs" loading={crmLoading} onClick={() => void loadCrmPreview()}>
                    重新提取
                  </Button>
                </div>
                {crmPreview && (
                  <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-subtle p-3.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-fg-muted">最低预算(元)</label>
                        <Input
                          type="number"
                          value={crmForm.budgetMin ?? ""}
                          onChange={(e) =>
                            setCrmForm({ ...crmForm, budgetMin: e.target.value ? Number(e.target.value) : undefined })
                          }
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-fg-muted">最高预算(元)</label>
                        <Input
                          type="number"
                          value={crmForm.budgetMax ?? ""}
                          onChange={(e) =>
                            setCrmForm({ ...crmForm, budgetMax: e.target.value ? Number(e.target.value) : undefined })
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-fg-muted">核实抗性/卡点</label>
                      <Input value={crmForm.blockersText} onChange={(e) => setCrmForm({ ...crmForm, blockersText: e.target.value })} />
                    </div>
                    <div>
                      <label className="mb-1 block text-fg-muted">下一步推进动作</label>
                      <Input value={crmForm.nextAction} onChange={(e) => setCrmForm({ ...crmForm, nextAction: e.target.value })} />
                    </div>
                    <div>
                      <label className="mb-1 block text-fg-muted">同步写入跟进摘要</label>
                      <Textarea
                        rows={3}
                        value={crmForm.followUpSummary}
                        onChange={(e) => setCrmForm({ ...crmForm, followUpSummary: e.target.value })}
                      />
                    </div>
                    <div className="flex flex-wrap gap-4">
                      <Switch
                        checked={crmForm.writeFollowUp}
                        onCheckedChange={(v) => setCrmForm({ ...crmForm, writeFollowUp: v })}
                        label="同时写入正式跟进记录"
                      />
                      <Switch
                        checked={crmForm.createWorkPlan}
                        onCheckedChange={(v) => setCrmForm({ ...crmForm, createWorkPlan: v })}
                        label={`同步创建工作日程 (${crmForm.workPlanTitle || "跟进提醒"})`}
                      />
                    </div>
                    <div className="flex justify-end">
                      <Button variant="primary" size="sm" loading={crmApplying} onClick={() => void submitCrmSync()}>
                        一键确认回写 CRM
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 4: Proposal Card */}
        {activeTab === "proposal" && (
          <div className="flex flex-col gap-3 text-xs">
            {!opportunityId ? (
              <EmptyState title="请先选择客户以生成算价方案卡" />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-subtle p-2.5">
                  <span>首付</span>
                  <Input
                    type="number"
                    className="h-8 w-16"
                    value={propForm.downPaymentPct}
                    onChange={(e) => setPropForm({ ...propForm, downPaymentPct: Number(e.target.value) || 20 })}
                  />
                  <span>% · 年限</span>
                  <Input
                    type="number"
                    className="h-8 w-16"
                    value={propForm.loanYears}
                    onChange={(e) => setPropForm({ ...propForm, loanYears: Number(e.target.value) || 30 })}
                  />
                  <span>年 · 利率</span>
                  <Input
                    type="number"
                    step={0.05}
                    className="h-8 w-20"
                    value={propForm.annualRatePct}
                    onChange={(e) => setPropForm({ ...propForm, annualRatePct: Number(e.target.value) || 3.15 })}
                  />
                  <span>%</span>
                  <Button variant="primary" size="xs" loading={propLoading} onClick={() => void loadProposalCard()}>
                    重算方案卡
                  </Button>
                </div>
                {propData && (
                  <>
                    <SurfaceCard padding="sm">
                      <div className="font-bold text-fg">{propData.headline}</div>
                      <p className="mt-1 text-fg-secondary leading-relaxed">{propData.tailoredPitch}</p>
                    </SurfaceCard>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {propData.units.map((u) => (
                        <SurfaceCard key={u.unitId} padding="sm">
                          <div className="font-semibold text-fg">
                            {u.projectName} · {u.unitLabel}
                          </div>
                          <div className="mt-0.5 text-fg-muted">
                            {u.layoutText} · {u.areaSqm}㎡ · 匹配度 {u.fitScore}分
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-2 font-semibold tabular-nums">
                            <span>总价 {fmtWanCompact(u.totalPrice)}</span>
                            <span className="text-brand-text">首付 {fmtWanCompact(u.downPaymentAmount)}</span>
                            <span className="text-success">月供 ¥{Math.round(u.monthlyPayment).toLocaleString()}</span>
                          </div>
                          <div className="mt-1 text-fg-secondary">{u.pros}</div>
                        </SurfaceCard>
                      ))}
                    </div>
                    <SurfaceCard padding="sm" className="border-emerald-200 bg-emerald-50/50">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-semibold text-emerald-900">微信转发方案卡文案</span>
                        <Button
                          variant="link"
                          size="xs"
                          onClick={() => void copyTextWithToast(propData.wechatShareText, "方案卡文案已复制")}
                        >
                          复制
                        </Button>
                      </div>
                      <pre className="m-0 whitespace-pre-wrap font-sans leading-relaxed text-emerald-950">
                        {propData.wechatShareText}
                      </pre>
                    </SurfaceCard>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 5: Real Call Roleplay */}
        {activeTab === "roleplay" && (
          <div className="flex flex-col gap-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-fg-muted">基于真实客户录音还原刁钻客户抗性，演练话术并实时教练打分</span>
              <Button variant="outline" size="xs" loading={rpLoading} onClick={() => void startRealRoleplay()}>
                开启新对练
              </Button>
            </div>
            {rpData && (
              <>
                <SurfaceCard padding="sm" className="bg-amber-50/50 border-amber-200">
                  <div className="flex items-center justify-between">
                    <strong className="text-fg">
                      角色：{rpData.personaTitle}（第 {rpData.roundNo} 轮）
                    </strong>
                    <StatusBadge tone={rpData.passed ? "success" : "warning"}>
                      教练评分 {rpData.coachScore} 分 {rpData.passed ? "已通关" : "继续打磨"}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-fg-secondary">{rpData.scenarioBrief}</p>
                  {rpData.originalWeakQuote && (
                    <p className="mt-1 text-danger">原通话薄弱点：{rpData.originalWeakQuote}</p>
                  )}
                </SurfaceCard>

                <div className="flex max-h-64 flex-col gap-2 overflow-y-auto rounded-xl border border-line bg-surface-subtle p-3">
                  {rpData.history.map((t, i) => (
                    <div
                      key={i}
                      className={cn(
                        "max-w-[85%] rounded-lg px-3 py-2",
                        t.role === "advisor" ? "self-end bg-emerald-100 text-emerald-950" : "self-start bg-white border border-line text-fg"
                      )}
                    >
                      <div className="mb-0.5 text-[11px] font-semibold text-fg-muted">
                        {t.role === "advisor" ? "我的演练回复" : rpData.personaTitle}
                        {t.score != null ? ` · 得分 ${t.score}` : ""}
                      </div>
                      <div>{t.content}</div>
                      {t.coachTip && <div className="mt-1 text-[11px] text-brand-text">点评：{t.coachTip}</div>}
                    </div>
                  ))}
                </div>

                {rpData.championCounterScript && (
                  <SurfaceCard padding="sm" className="bg-emerald-50/50 border-emerald-200">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-semibold text-emerald-900">销冠示范回应</span>
                      <Button
                        variant="link"
                        size="xs"
                        onClick={() => void copyTextWithToast(rpData.championCounterScript, "示范回应已复制")}
                      >
                        复制
                      </Button>
                    </div>
                    <p className="text-emerald-950">{rpData.championCounterScript}</p>
                  </SurfaceCard>
                )}

                <div className="flex gap-2">
                  <Input
                    value={rpInput}
                    onChange={(e) => setRpInput(e.target.value)}
                    placeholder="输入你的应对回复，按回车提交打分…"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void sendRoleplayTurn();
                    }}
                  />
                  <Button variant="primary" size="md" loading={rpLoading} onClick={() => void sendRoleplayTurn()}>
                    提交回应
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 6: Agent */}
        {activeTab === "agent" && (
          <div className="flex flex-col gap-3 text-xs">
            <div className="flex gap-2">
              <Textarea
                rows={3}
                value={agentInput}
                onChange={(e) => setAgentInput(e.target.value)}
                placeholder="输入一句话指令，如：张先生预算提到220万，周六下午3点看118平三房，帮我更新需求并约带看…"
              />
            </div>
            <div className="flex items-center justify-between">
              <Button variant="outline" size="xs" onClick={toggleVoice}>
                {voiceListening ? <MicOff className="h-3.5 w-3.5 text-danger" /> : <Mic className="h-3.5 w-3.5" />}
                {voiceListening ? "停止语音" : "语音输入"}
              </Button>
              <Button variant="primary" size="xs" loading={agentPlanning} onClick={() => void runAgentPlan()}>
                <Sparkles className="h-3.5 w-3.5" />
                生成执行计划
              </Button>
            </div>
            {agentPlan && (
              <SurfaceCard padding="sm" className="flex flex-col gap-2">
                <div className="font-semibold text-fg">{agentPlan.intentSummary}</div>
                {agentPlan.actions.map((a, idx) => (
                  <label key={a.actionId} className="flex items-start gap-2 rounded-lg border border-line p-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a.selected}
                      onChange={(e) => {
                        const next = [...agentPlan.actions];
                        next[idx] = { ...a, selected: e.target.checked };
                        setAgentPlan({ ...agentPlan, actions: next });
                      }}
                    />
                    <div>
                      <div className="font-medium text-fg">{a.title}</div>
                      <div className="text-fg-secondary">{a.summary}</div>
                    </div>
                  </label>
                ))}
                <div className="flex justify-end">
                  <Button variant="primary" size="xs" loading={agentExecuting} onClick={() => void runAgentExecute()}>
                    执行所选动作
                  </Button>
                </div>
              </SurfaceCard>
            )}
            {agentReceipt && (
              <InlineAlert tone="success" title={agentReceipt.summary}>
                <div className="mt-1 flex flex-col gap-1">
                  {agentReceipt.receipts.map((r) => (
                    <div key={r.actionId} className="flex items-center justify-between">
                      <span>
                        [{r.status}] {r.message}
                      </span>
                      {r.jumpPath && (
                        <Button
                          variant="link"
                          size="xs"
                          onClick={() => {
                            onOpenChange(false);
                            navigate(r.jumpPath!);
                          }}
                        >
                          查看
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </InlineAlert>
            )}
            {agentHistory.length > 0 && (
              <div className="text-fg-muted">
                最近代办记录：{agentHistory.slice(0, 3).map((h) => h.instruction).join(" / ")}
              </div>
            )}
          </div>
        )}
      </div>
    </WorkspaceDrawer>
  );
}
