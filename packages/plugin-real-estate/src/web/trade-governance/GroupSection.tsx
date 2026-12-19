import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { EChartsOption } from "echarts";
import { ChevronDown, ChevronRight, RefreshCw, Upload } from "lucide-react";
import { fetchWorkflowDefinitions, type ProcessDefinitionRow } from "@saas-basics/core-sdk/api/workflow";
import {
  Button,
  InlineAlert,
  Input,
  ModalDialog,
  SegmentedTabs,
  Select,
  SurfaceCard,
  Switch,
  Textarea
} from "@saas-basics/ui";
import {
  createReCrossStoreCoop,
  decideReCrossStoreCoop,
  estateTeamMembers,
  generateReLegalEntityBatches,
  getReCockpitOrgTree,
  getReGroupConsolidatedReport,
  importReLegacyData,
  listReCrossStoreCoops,
  queryReAiManagerInsight,
  resolveReGroupPolicyEffective,
  saveReGroupPolicy,
  type ReAiManagerInsight,
  type ReGroupConsolidatedReport,
  type ReLegalEntityBatch,
  type ReOrgNodeItem,
  type TeamMember
} from "../../api";

interface ReCrossStoreCoopRow {
  id: number;
  opportunityId: number;
  partnerDeptId: number;
  partnerSplitPct: number;
  coopStatus: string;
  allowedActions?: string[];
  [key: string]: unknown;
}
import { localWorkDate } from "../../../../../shared/real-estate/calendar";
import { formatExactMoney } from "../../utils/re-money";
import { ReBusinessQueue } from "../workbench/ReBusinessQueue";
import { ReAccountingPeriods, type ReAccountingPeriodsHandle } from "./ReAccountingPeriods";
import { ReLedgerPolicies } from "./ReLedgerPolicies";
import { ReOaApprovalCenter } from "./ReOaApprovalCenter";
import { ReVoucherSources, VOUCHER_STATES, readVoucherTotals, voucherAmount } from "./ReVoucherSources";
import {
  DataTableShell,
  PromptModal,
  ReTablePager,
  SENTINEL_NONE,
  TD_CLS,
  TH_CLS,
  downloadCsvFile,
  errMsg,
  legacyTemplates,
  parseLegacyRowsFromTableText,
  useClientPagination,
  useCurrentAuth,
  useEChart,
  useReWorkPage,
  useTradeGovernanceStore,
  type LegacyKind,
  type ParsedLegacyImportRow
} from "./_shared";

const ACTION_LABELS: Record<string, string> = {
  ACCEPT: "同意合作",
  CANCEL: "撤销申请",
  DISPUTE: "发起争议",
  ADJUDICATE: "确认裁决"
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: "待对方确认",
  PROPOSED: "待对方确认",
  ACTIVE: "合作中",
  DISPUTED: "等待裁决",
  ADJUDICATED: "已裁决",
  CANCELLED: "已撤销"
};

interface PolicyTemplate {
  key: string;
  label: string;
  kind: "number" | "boolean";
  valueLabel: string;
  field: string;
  unit: string;
  defaultVal: number | boolean;
  min?: number;
  max?: number;
}

const POLICY_TEMPLATES: PolicyTemplate[] = [
  { key: "FILING_PROTECTION_DAYS", label: "报备保护期（天）", kind: "number", valueLabel: "保护天数", field: "protectionDays", unit: "天", defaultVal: 7, min: 1, max: 90 },
  { key: "HOLD_MAX_HOURS", label: "锁房最长保留时长", kind: "number", valueLabel: "保留小时", field: "maxHoldHours", unit: "小时", defaultVal: 48, min: 1, max: 720 },
  { key: "POOL_DROP_OVERDUE_DAYS", label: "客户逾期掉公海天数", kind: "number", valueLabel: "逾期天数", field: "overdueDays", unit: "天", defaultVal: 7, min: 1, max: 180 },
  { key: "DISCOUNT_APPROVAL_FLOOR", label: "案场特批折扣底线", kind: "number", valueLabel: "最低折扣(%)", field: "minDiscountPct", unit: "%", defaultVal: 95, min: 50, max: 100 },
  { key: "COOP_DEFAULT_SPLIT_PCT", label: "跨店联卖默认分成", kind: "number", valueLabel: "合作分成(%)", field: "partnerSplitPct", unit: "%", defaultVal: 40, min: 5, max: 95 },
  { key: "VISIT_RECORDING_REQUIRED", label: "带看强制录音合规", kind: "boolean", valueLabel: "强制录音", field: "recordingRequired", unit: "", defaultVal: true }
];

const POLICY_SCOPE_LABELS: Record<string, string> = {
  HEADQUARTERS: "集团总部",
  CITY_REGION: "区域 / 城市",
  STORE: "门店 / 案场"
};

function formatPolicyReadable(key: string, jsonStr: string) {
  const tpl = POLICY_TEMPLATES.find((t) => t.key === key);
  try {
    const obj = JSON.parse(jsonStr || "{}") as Record<string, unknown>;
    if (tpl && tpl.field in obj) {
      const v = obj[tpl.field];
      if (tpl.kind === "boolean") return `${tpl.label}：${v ? "强制开启" : "不强制"}`;
      return `${tpl.label}：${String(v)}${tpl.unit}`;
    }
  } catch {
    // fallback
  }
  return jsonStr;
}

export function GroupSection() {
  const { user, hasPermission, hasFeature } = useCurrentAuth();
  const store = useTradeGovernanceStore();
  const { handle, pageLabel, recordId } = useReWorkPage();

  const permit = useCallback((p: string) => hasPermission(`biz_real_estate:${p}`), [hasPermission]);
  const showCoops = (permit("cooperate") || permit("team")) && (!handle || handle === "team/cooperation");
  const showOa = permit("oa") && (!handle || handle.startsWith("oa/"));
  const showPolicies = permit("governance") && (!handle || handle === "settings/policies");
  const showBatches = permit("cash_review") && (!handle || handle === "funds/reconciliation");
  const showImports = permit("governance") && (!handle || handle === "settings/imports");
  const showDashboard = permit("analytics") && (!handle || handle === "analytics/group");

  const defaultTab = showCoops || showOa ? "coop_oa" : showPolicies || showBatches ? "policy_legal" : showImports ? "legacy" : "dashboard";
  const [activeTab, setActiveTab] = useState(defaultTab);
  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [workflows, setWorkflows] = useState<ProcessDefinitionRow[]>([]);
  const [coops, setCoops] = useState<ReCrossStoreCoopRow[]>([]);
  const [consolidatedReport, setConsolidatedReport] = useState<ReGroupConsolidatedReport | null>(null);
  const [legalEntityBatches, setLegalEntityBatches] = useState<ReLegalEntityBatch[]>([]);
  const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});
  const [aiInsight, setAiInsight] = useState<ReAiManagerInsight | null>(null);
  const [aiQuestion, setAiQuestion] = useState("本月哪个项目转化高，跨店协作与隐私保护客户如何分布？");

  // Coop modal & decide prompt
  const [coopOpen, setCoopOpen] = useState(false);
  const [coopForm, setCoopForm] = useState({
    opportunityId: undefined as number | undefined,
    orderId: undefined as number | undefined,
    partnerUserId: undefined as number | undefined,
    partnerSplitPct: 40
  });
  const [decideTarget, setDecideTarget] = useState<{ coop: ReCrossStoreCoopRow; action: string } | null>(null);

  // Policy
  const [policyOrgOptions, setPolicyOrgOptions] = useState<ReOrgNodeItem[]>([]);
  const [scopeLevel, setScopeLevel] = useState("HEADQUARTERS");
  const [orgNodeId, setOrgNodeId] = useState<number | undefined>(undefined);
  const [policyKey, setPolicyKey] = useState("FILING_PROTECTION_DAYS");
  const [policyNumVal, setPolicyNumVal] = useState(7);
  const [policyBoolVal, setPolicyBoolVal] = useState(true);
  const [resolvedPolicy, setResolvedPolicy] = useState<{ scopeLevel: string; policyKey: string; policyJson: string } | null>(null);

  // Legal entity batches
  const initialMonth = localWorkDate().slice(0, 7);
  const suggestBatchNo = useCallback(
    (month: string) => `DZ-${month.replace("-", "")}-${user?.userId || "0"}-${Date.now().toString(36).toUpperCase()}`,
    [user?.userId]
  );
  const [settlementMonth, setSettlementMonth] = useState(initialMonth);
  const [batchNo, setBatchNo] = useState(() => `DZ-${initialMonth.replace("-", "")}-0-${Date.now().toString(36).toUpperCase()}`);
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [batchError, setBatchError] = useState("");
  const periodsRef = useRef<ReAccountingPeriodsHandle | null>(null);

  // Legacy import
  const [legacyKind, setLegacyKind] = useState<LegacyKind>("OPPORTUNITY");
  const [legacyRawText, setLegacyRawText] = useState("");
  const [legacyParsedRows, setLegacyParsedRows] = useState<ParsedLegacyImportRow[]>([]);
  const [legacyErrors, setLegacyErrors] = useState<string[]>([]);
  const [legacyResult, setLegacyResult] = useState<{
    status: string;
    successCount: number;
    skippedCount: number;
    totalCount: number;
    reconciledAmount: number;
    errorSummary?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activePolicyTpl = POLICY_TEMPLATES.find((t) => t.key === policyKey) || POLICY_TEMPLATES[0];
  const coopPager = useClientPagination(coops, 20);
  const batchPager = useClientPagination(legalEntityBatches, 20);

  const chartOption = useMemo<EChartsOption | null>(() => {
    if (!consolidatedReport) return null;
    const rows = consolidatedReport.storeBreakdown || [];
    return {
      tooltip: { trigger: "axis" },
      grid: { top: 44, left: 20, right: 20, bottom: 28, containLabel: true },
      xAxis: {
        type: "category",
        data: rows.length ? rows.map((r) => `门店 #${r.deptId}`) : ["总部汇总"],
        axisLabel: { color: "#64748b", fontSize: 11 }
      },
      yAxis: {
        type: "value",
        name: "分摊签约额(元)",
        nameGap: 14,
        nameTextStyle: { color: "#64748b", fontSize: 12 },
        axisLabel: { color: "#64748b", fontSize: 11 }
      },
      series: [
        {
          name: "去重分摊签约额",
          type: "bar",
          barMaxWidth: 38,
          itemStyle: { color: "#2563eb", borderRadius: [4, 4, 0, 0] },
          data: rows.length
            ? rows.map((r) => Number(r.allocatedGmv || 0))
            : [Number(consolidatedReport.deduplicatedSignedGmv || 0)]
        }
      ]
    };
  }, [consolidatedReport]);
  const chartRef = useEChart(chartOption);

  const loadGroupData = useCallback(async () => {
    setLoading(true);
    try {
      const [coopRows, orgTreeRes, report] = await Promise.all([
        showCoops ? listReCrossStoreCoops() : Promise.resolve([]),
        showPolicies ? getReCockpitOrgTree().catch(() => null) : Promise.resolve(null),
        showDashboard ? getReGroupConsolidatedReport() : Promise.resolve(null)
      ]);
      setCoops(coopRows.filter((r) => !recordId || r.id === recordId));
      if (orgTreeRes?.nodes?.length) {
        setPolicyOrgOptions(orgTreeRes.nodes);
        setOrgNodeId((prev) => prev ?? orgTreeRes.nodes[0].id);
      }
      setConsolidatedReport(report);
    } catch (e) {
      toast.error(errMsg(e, "加载门店与集团经营数据失败"));
    } finally {
      setLoading(false);
    }
  }, [showCoops, showPolicies, showDashboard, recordId]);

  useEffect(() => {
    void (async () => {
      await Promise.all([
        showCoops ? store.ensureOpportunities() : undefined,
        showOa ? store.ensureProjects() : undefined
      ]);
      if (showOa && hasFeature("workflow")) {
        try {
          const defs = await fetchWorkflowDefinitions({ status: "PUBLISHED" });
          setWorkflows(defs);
        } catch {
          toast.warning("审批模板未能加载，请检查工作流权限后重试");
        }
      }
      await loadGroupData();
    })();
  }, [showCoops, showOa, hasFeature, loadGroupData]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCoopModal = async () => {
    setCoopForm({
      opportunityId: store.selectedOpportunityId,
      orderId: undefined,
      partnerUserId: undefined,
      partnerSplitPct: 40
    });
    try {
      const list = await estateTeamMembers("", true);
      setMembers(list);
    } catch {
      // ignore
    }
    setCoopOpen(true);
  };

  const submitCoop = async () => {
    const partner = members.find((m) => m.id === coopForm.partnerUserId);
    if (!coopForm.opportunityId || !partner) {
      toast.warning("请选择客户机会与协作顾问");
      return;
    }
    try {
      await createReCrossStoreCoop({
        opportunityId: coopForm.opportunityId,
        orderId: coopForm.orderId,
        partnerDeptId: partner.deptId,
        partnerUserId: partner.id,
        partnerSplitPct: coopForm.partnerSplitPct
      });
      toast.success("跨店联卖协作已发起");
      setCoopOpen(false);
      await loadGroupData();
    } catch (e) {
      toast.error(errMsg(e, "发起跨店联卖失败"));
    }
  };

  const handlePolicyKeyChange = (nextKey: string) => {
    setPolicyKey(nextKey);
    const tpl = POLICY_TEMPLATES.find((t) => t.key === nextKey) || POLICY_TEMPLATES[0];
    if (tpl.kind === "boolean") setPolicyBoolVal(Boolean(tpl.defaultVal));
    else setPolicyNumVal(Number(tpl.defaultVal));
  };

  const submitGroupPolicy = async () => {
    const val = activePolicyTpl.kind === "boolean" ? policyBoolVal : policyNumVal;
    const policyJson = JSON.stringify({ [activePolicyTpl.field]: val });
    try {
      await saveReGroupPolicy({
        scopeLevel,
        orgNodeId,
        policyKey: policyKey.trim(),
        policyJson
      });
      toast.success(`已发布规则：${activePolicyTpl.label}`);
    } catch (e) {
      toast.error(errMsg(e, "保存政策失败"));
    }
  };

  const testResolvePolicy = async () => {
    try {
      const res = await resolveReGroupPolicyEffective(
        policyKey,
        scopeLevel === "CITY_REGION" ? orgNodeId : undefined,
        scopeLevel === "STORE" ? orgNodeId : undefined
      );
      setResolvedPolicy(res);
    } catch (e) {
      toast.error(errMsg(e, "试算规则失败"));
    }
  };

  const handleGenerateBatches = async () => {
    if (generating) return;
    if (!batchNo.trim() || !settlementMonth) {
      setBatchError("请选择结算月并填写批次号");
      return;
    }
    setGenerating(true);
    setLegalEntityBatches([]);
    setGenerated(false);
    setBatchError("");
    try {
      const list = await generateReLegalEntityBatches(batchNo.trim(), settlementMonth);
      setLegalEntityBatches(list);
      setGenerated(true);
      if (list.length) {
        void periodsRef.current?.showBatch(list[0].legalEntityName, settlementMonth);
      }
    } catch (e) {
      setBatchError(errMsg(e, "对账单生成失败，请重试"));
    } finally {
      setGenerating(false);
    }
  };

  const parseLegacyText = (raw: string, kind: LegacyKind = legacyKind) => {
    const res = parseLegacyRowsFromTableText(raw, kind);
    setLegacyParsedRows(res.rows);
    setLegacyErrors(res.errors);
    setLegacyResult(null);
  };

  const runLegacyImport = async (previewOnly: boolean) => {
    if (!legacyParsedRows.length) {
      toast.warning("请先粘贴或上传有效的存量迁移数据");
      return;
    }
    try {
      const res = await importReLegacyData({
        importKind: legacyKind,
        previewOnly,
        rows: legacyParsedRows as unknown as Array<Record<string, unknown>>
      });
      setLegacyResult(res);
      if (!previewOnly) {
        toast.success(`正式迁入完成：成功 ${res.successCount} / ${res.totalCount} 条`);
      }
    } catch (e) {
      toast.error(errMsg(e, "迁移执行失败"));
    }
  };

  const askAiInsight = async () => {
    if (!aiQuestion.trim()) return;
    try {
      const res = await queryReAiManagerInsight(aiQuestion.trim());
      setAiInsight(res);
    } catch (e) {
      toast.error(errMsg(e, "AI 洞察提问失败"));
    }
  };

  const exportConsolidatedCsv = () => {
    if (!consolidatedReport) return;
    downloadCsvFile(
      `group-consolidated-${localWorkDate()}.csv`,
      ["门店/法人维度", "名称", "金额/签约GMV(元)", "联卖订单数"],
      [
        ["集团去重合计", "去重签约GMV", consolidatedReport.deduplicatedSignedGmv, consolidatedReport.deduplicatedOrderCount],
        ...(consolidatedReport.storeBreakdown || []).map((s) => ["门店分摊", `门店#${s.deptId}`, s.allocatedGmv, s.coopOrderCount]),
        ...Object.entries(consolidatedReport.legalEntityBreakdown || {}).map(([k, v]) => ["收款法人", k, v, "-"])
      ]
    );
  };

  const tabOptions = [
    ...(showCoops || showOa ? [{ value: "coop_oa", label: `跨店联卖与门店 OA (${coops.length})` }] : []),
    ...(showPolicies || showBatches ? [{ value: "policy_legal", label: "集团政策与多法人对账" }] : []),
    ...(showImports ? [{ value: "legacy", label: "存量历史迁入" }] : []),
    ...(showDashboard ? [{ value: "dashboard", label: "集团去重经营看板" }] : [])
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[18px] font-bold text-fg">{pageLabel || "门店与集团经营"}</h2>
        <Button
          variant="outline"
          size="xs"
          loading={loading}
          onClick={() =>
            handle === "funds/reconciliation" ? void periodsRef.current?.reload() : void loadGroupData()
          }
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新数据
        </Button>
      </div>

      {!handle && tabOptions.length > 1 && (
        <SegmentedTabs value={activeTab} onChange={setActiveTab} options={tabOptions} />
      )}

      {/* Tab 1: 跨店联卖与门店 OA */}
      {activeTab === "coop_oa" && (showCoops || showOa) && (
        <div className={`grid grid-cols-1 gap-4 ${!handle && showCoops && showOa ? "lg:grid-cols-2" : ""}`}>
          {showCoops && (
            <SurfaceCard className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <strong className="text-sm font-semibold text-fg">跨店联卖分佣协作</strong>
                {permit("team") && (
                  <Button variant="primary" size="xs" onClick={() => void openCoopModal()}>
                    发起联卖
                  </Button>
                )}
              </div>
              <DataTableShell>
                <thead>
                  <tr>
                    <th className={TH_CLS}>商机编号</th>
                    <th className={TH_CLS}>协作门店</th>
                    <th className={TH_CLS}>合作分成%</th>
                    <th className={TH_CLS}>状态</th>
                    <th className={TH_CLS}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {coopPager.pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-subtle/50">
                      <td className={`${TD_CLS} tabular-nums`}>{row.opportunityId}</td>
                      <td className={`${TD_CLS} tabular-nums`}>{row.partnerDeptId}</td>
                      <td className={`${TD_CLS} tabular-nums`}>{row.partnerSplitPct}%</td>
                      <td className={TD_CLS}>{STATUS_LABELS[row.coopStatus] || row.coopStatus}</td>
                      <td className={TD_CLS}>
                        <div className="flex flex-wrap gap-1.5">
                          {(row.allowedActions || []).map((action: string) => (
                            <Button
                              key={action}
                              variant="link"
                              size="xs"
                              onClick={() => setDecideTarget({ coop: row, action })}
                            >
                              {ACTION_LABELS[action] || action}
                            </Button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {coopPager.pagedRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-xs text-fg-muted">
                        暂无跨店联卖记录
                      </td>
                    </tr>
                  )}
                </tbody>
              </DataTableShell>
              <ReTablePager
                total={coopPager.total}
                page={coopPager.page}
                size={coopPager.size}
                onPageChange={coopPager.setPage}
                onSizeChange={coopPager.setSize}
              />
            </SurfaceCard>
          )}
          {showOa && <ReOaApprovalCenter mode={handle} workflows={workflows} />}
        </div>
      )}

      {/* Tab 2: 集团政策与多法人对账 */}
      {activeTab === "policy_legal" && (showPolicies || showBatches) && (
        <div className={`grid grid-cols-1 gap-4 ${!handle && showPolicies && showBatches ? "lg:grid-cols-2" : ""}`}>
          {showPolicies && (
            <SurfaceCard className="space-y-3 p-4">
              <strong className="block text-sm font-semibold text-fg">
                组织政策规则配置（支持集团、区域、门店逐级继承）
              </strong>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs text-fg-muted">适用层级</label>
                  <Select
                    size="sm"
                    value={scopeLevel}
                    onValueChange={setScopeLevel}
                    options={[
                      { value: "HEADQUARTERS", label: "集团总部" },
                      { value: "CITY_REGION", label: "区域 / 城市" },
                      { value: "STORE", label: "门店 / 案场" }
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-fg-muted">适用组织</label>
                  <Select
                    size="sm"
                    value={orgNodeId ? String(orgNodeId) : SENTINEL_NONE}
                    onValueChange={(v) => setOrgNodeId(v === SENTINEL_NONE ? undefined : Number(v))}
                    options={[
                      { value: SENTINEL_NONE, label: "选择组织节点" },
                      ...policyOrgOptions.map((d) => ({ value: String(d.id), label: d.deptName }))
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-fg-muted">业务规则项</label>
                  <Select
                    size="sm"
                    value={policyKey}
                    onValueChange={handlePolicyKeyChange}
                    options={POLICY_TEMPLATES.map((tpl) => ({ value: tpl.key, label: tpl.label }))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-fg-muted">{activePolicyTpl.valueLabel}</label>
                  {activePolicyTpl.kind === "boolean" ? (
                    <div className="flex h-8 items-center gap-2">
                      <Switch checked={policyBoolVal} onCheckedChange={setPolicyBoolVal} />
                      <span className="text-xs text-fg">{policyBoolVal ? "强制开启" : "不强制"}</span>
                    </div>
                  ) : (
                    <Input
                      type="number"
                      min={activePolicyTpl.min}
                      max={activePolicyTpl.max}
                      value={String(policyNumVal)}
                      onChange={(e) => setPolicyNumVal(Number(e.target.value) || 0)}
                    />
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="xs" onClick={() => void submitGroupPolicy()}>
                  保存并发布规则
                </Button>
                <Button variant="outline" size="xs" onClick={() => void testResolvePolicy()}>
                  试算当前组织生效规则
                </Button>
              </div>
              {handle && <ReBusinessQueue source="settings/policies" embedded />}
              {resolvedPolicy && (
                <InlineAlert tone="success">
                  生效层级：{POLICY_SCOPE_LABELS[resolvedPolicy.scopeLevel] || resolvedPolicy.scopeLevel} · 生效配置：
                  {formatPolicyReadable(resolvedPolicy.policyKey, resolvedPolicy.policyJson)}
                </InlineAlert>
              )}
            </SurfaceCard>
          )}

          {showBatches && (
            <SurfaceCard className="space-y-3 p-4">
              <strong className="block text-sm font-semibold text-fg">按月生成法人对账单</strong>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-fg-muted">结算月</label>
                <input
                  type="month"
                  value={settlementMonth}
                  onChange={(e) => {
                    const m = e.target.value;
                    setSettlementMonth(m);
                    setBatchNo(suggestBatchNo(m));
                  }}
                  className="h-8 rounded-md border border-line bg-surface px-2 text-xs text-fg"
                />
                <label className="text-xs text-fg-muted">批次号</label>
                <Input
                  className="w-60"
                  maxLength={64}
                  value={batchNo}
                  onChange={(e) => {
                    setBatchNo(e.target.value);
                    setLegalEntityBatches([]);
                    setGenerated(false);
                    setBatchError("");
                  }}
                />
                <Button variant="primary" size="xs" loading={generating} onClick={() => void handleGenerateBatches()}>
                  生成对账单
                </Button>
              </div>
              {batchError && <InlineAlert tone="danger" title={batchError} />}
              {generated && !legalEntityBatches.length && (
                <p className="text-xs text-fg-muted">本月权限范围内没有待归集的单据，可切换结算月，或在下方查找已有批次。</p>
              )}
              {generated && legalEntityBatches.length > 0 && (
                <p className="text-xs text-fg-muted">
                  批次 {batchNo} 包含 {legalEntityBatches.length} 家法人。
                </p>
              )}
              {legalEntityBatches.length > 0 && (
                <>
                  <DataTableShell>
                    <thead>
                      <tr>
                        <th className={`${TH_CLS} w-8`} />
                        <th className={TH_CLS}>法人主体</th>
                        <th className={TH_CLS}>实收净额 / 佣金</th>
                        <th className={TH_CLS}>对账状态</th>
                        <th className={TH_CLS}>来源</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batchPager.pagedRows.map((row) => {
                        const rowKey = `${row.batchNo}-${row.legalEntityName}`;
                        const expanded = Boolean(expandedBatchIds[rowKey]);
                        const totals = readVoucherTotals(row.totalsByCurrencyJson);
                        return (
                          <Fragment key={rowKey}>
                            <tr className="hover:bg-surface-subtle/50">
                              <td className={TD_CLS}>
                                <button
                                  type="button"
                                  className="text-fg-muted hover:text-fg cursor-pointer"
                                  onClick={() => setExpandedBatchIds((p) => ({ ...p, [rowKey]: !p[rowKey] }))}
                                >
                                  {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                </button>
                              </td>
                              <td className={`${TD_CLS} font-medium`}>{row.legalEntityName}</td>
                              <td className={`${TD_CLS} tabular-nums`}>
                                {totals.length > 0 ? (
                                  totals.map((t) => (
                                    <div key={t.currency}>
                                      {voucherAmount(t.receipts, t.currency)} / {voucherAmount(t.commissions, t.currency)}
                                    </div>
                                  ))
                                ) : (
                                  <span className="text-fg-muted">该批次未登记币种明细</span>
                                )}
                              </td>
                              <td className={TD_CLS}>{VOUCHER_STATES[row.reconcileStatus] || row.reconcileStatus}</td>
                              <td className={TD_CLS}>
                                {row.voucherKey ? <ReVoucherSources batch={row} /> : <span>历史汇总</span>}
                              </td>
                            </tr>
                            {expanded && (
                              <tr>
                                <td colSpan={5} className="bg-surface-subtle/50 p-3">
                                  <ReLedgerPolicies snapshot={row.appliedPoliciesJson} />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </DataTableShell>
                  <ReTablePager
                    total={batchPager.total}
                    page={batchPager.page}
                    size={batchPager.size}
                    onPageChange={batchPager.setPage}
                    onSizeChange={batchPager.setSize}
                  />
                </>
              )}
              {generated && (
                <Button variant="link" size="xs" onClick={() => setBatchNo(suggestBatchNo(settlementMonth))}>
                  使用新批次号
                </Button>
              )}
              {handle && <ReAccountingPeriods ref={periodsRef} />}
            </SurfaceCard>
          )}
        </div>
      )}

      {/* Tab 3: 存量历史迁入 */}
      {activeTab === "legacy" && showImports && (
        <div className="space-y-3">
          <SurfaceCard className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedTabs
                  size="sm"
                  value={legacyKind}
                  onChange={(v) => {
                    const next = v as LegacyKind;
                    setLegacyKind(next);
                    setLegacyRawText("");
                    setLegacyParsedRows([]);
                    setLegacyErrors([]);
                    setLegacyResult(null);
                  }}
                  options={[
                    { value: "OPPORTUNITY", label: "存量购房机会" },
                    { value: "UNIT", label: "房源及价表" },
                    { value: "VISIT", label: "未完预约" },
                    { value: "COMMISSION_OPENING", label: "未结佣与期初余额" }
                  ]}
                />
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    downloadCsvFile(`legacy-${legacyKind.toLowerCase()}-template.csv`, legacyTemplates[legacyKind], [])
                  }
                >
                  下载模板 CSV
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const txt = String(reader.result || "");
                      setLegacyRawText(txt);
                      parseLegacyText(txt);
                    };
                    reader.readAsText(file, "utf-8");
                    e.target.value = "";
                  }}
                />
                <Button variant="soft" size="xs" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5" />
                  上传 CSV 文件
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  disabled={!legacyParsedRows.length}
                  onClick={() => void runLegacyImport(true)}
                >
                  预检（{legacyParsedRows.length} 条）
                </Button>
                <Button
                  variant="primary"
                  size="xs"
                  disabled={!legacyResult}
                  onClick={() => void runLegacyImport(false)}
                >
                  确认正式迁入
                </Button>
              </div>
            </div>
            <Textarea
              rows={5}
              value={legacyRawText}
              placeholder={`粘贴带表头的 Excel 内容：${legacyTemplates[legacyKind].join("、")}`}
              onChange={(e) => {
                setLegacyRawText(e.target.value);
                parseLegacyText(e.target.value);
              }}
            />
            {legacyErrors.length > 0 && <InlineAlert tone="danger">{legacyErrors.join("；")}</InlineAlert>}
            {legacyResult && (
              <InlineAlert tone="success">
                {legacyResult.status === "PREVIEWED" ? "预检" : "迁入"}：新增 {legacyResult.successCount} 条，已处理{" "}
                {legacyResult.skippedCount} 条，共 {legacyResult.totalCount} 条。核对金额 {legacyResult.reconciledAmount}{" "}
                元。行号从首条数据起算。
                {legacyResult.errorSummary ? ` · ${legacyResult.errorSummary}` : ""}
              </InlineAlert>
            )}
          </SurfaceCard>
          {handle && <ReBusinessQueue source="settings/imports" embedded />}
        </div>
      )}

      {/* Tab 4: 集团去重合并经营看板 */}
      {activeTab === "dashboard" && showDashboard && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button variant="outline" size="xs" onClick={exportConsolidatedCsv}>
              导出经营汇总 CSV
            </Button>
          </div>
          {consolidatedReport && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <SurfaceCard className="p-3.5">
                <div className="text-xs text-fg-muted">集团去重成交单</div>
                <div className="mt-1 text-xl font-bold text-fg tabular-nums">
                  {consolidatedReport.deduplicatedOrderCount} 单
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-3.5">
                <div className="text-xs text-fg-muted">去重签约额</div>
                <div className="mt-1 text-xl font-bold text-fg tabular-nums">
                  {formatExactMoney(consolidatedReport.deduplicatedSignedGmv)}
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-3.5">
                <div className="text-xs text-fg-muted">累计实收</div>
                <div className="mt-1 text-xl font-bold text-fg tabular-nums">
                  {formatExactMoney(consolidatedReport.totalReceipts)}
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-3.5">
                <div className="text-xs text-fg-muted">净应发佣金</div>
                <div className="mt-1 text-xl font-bold text-fg tabular-nums">
                  {formatExactMoney(consolidatedReport.totalNetCommissions)}
                </div>
              </SurfaceCard>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
            <SurfaceCard className="p-4">
              <div className="mb-2 text-sm font-semibold text-fg">
                门店去重分摊签约额分布（联卖按分成比例拆分，杜绝重复统计）
              </div>
              <div ref={chartRef} className="h-[280px] w-full" />
            </SurfaceCard>

            <SurfaceCard className="space-y-3 p-4">
              <div className="text-sm font-semibold text-fg">AI 经营洞察（遵循个人隐私权限）</div>
              <div className="flex gap-2">
                <Input
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="输入经营分析问题..."
                />
                <Button variant="primary" size="sm" onClick={() => void askAiInsight()}>
                  提问
                </Button>
              </div>
              {aiInsight && (
                <div className="space-y-1.5 text-[13px] leading-relaxed text-fg-secondary">
                  <p>{aiInsight.answer}</p>
                  <div className="text-xs text-fg-muted">
                    纳入公开样本 {aiInsight.includedPublicCount} 组，隐私脱敏 {aiInsight.redactedSummaryOnlyCount} 组
                  </div>
                </div>
              )}
            </SurfaceCard>
          </div>

          {Boolean(consolidatedReport?.unassignedOrderCount) && (
            <>
              <InlineAlert
                tone="warning"
                title={`有 ${consolidatedReport?.unassignedOrderCount} 笔成交需要核实门店，合计 ${formatExactMoney(
                  consolidatedReport?.unassignedSignedGmv
                )}`}
              />
              {permit("governance") && <ReBusinessQueue source="analytics/ownership" embedded />}
            </>
          )}
        </div>
      )}

      {/* 跨店联卖发起弹窗 */}
      <ModalDialog
        open={coopOpen}
        onOpenChange={setCoopOpen}
        title="发起跨店联卖协作"
        maxWidth="480px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCoopOpen(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitCoop()}>
              发起协作
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-fg-secondary">客户机会</label>
            <Select
              size="sm"
              value={coopForm.opportunityId ? String(coopForm.opportunityId) : SENTINEL_NONE}
              onValueChange={(v) =>
                setCoopForm((p) => ({ ...p, opportunityId: v === SENTINEL_NONE ? undefined : Number(v) }))
              }
              options={[
                { value: SENTINEL_NONE, label: "请选择客户机会" },
                ...store.opportunities.map((o) => ({ value: String(o.id), label: `${o.title} (${o.opportunityCode})` }))
              ]}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-fg-secondary">协作顾问</label>
            <Select
              size="sm"
              value={coopForm.partnerUserId ? String(coopForm.partnerUserId) : SENTINEL_NONE}
              onValueChange={(v) =>
                setCoopForm((p) => ({ ...p, partnerUserId: v === SENTINEL_NONE ? undefined : Number(v) }))
              }
              options={[
                { value: SENTINEL_NONE, label: "请选择协作顾问" },
                ...members.map((u) => ({ value: String(u.id), label: `${u.deptName} · ${u.label}` }))
              ]}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-fg-secondary">对方分佣(%)</label>
            <Input
              type="number"
              min={1}
              max={99}
              value={String(coopForm.partnerSplitPct)}
              onChange={(e) => setCoopForm((p) => ({ ...p, partnerSplitPct: Number(e.target.value) || 40 }))}
            />
          </div>
        </div>
      </ModalDialog>

      {/* 跨店联卖决策弹窗 */}
      <PromptModal
        open={Boolean(decideTarget)}
        onOpenChange={(v) => {
          if (!v) setDecideTarget(null);
        }}
        title={decideTarget ? ACTION_LABELS[decideTarget.action] || "跨店联卖确认" : "确认"}
        description="请输入确认或仲裁说明："
        placeholder="填写办理说明"
        onConfirm={async (reason) => {
          if (!decideTarget) return;
          try {
            await decideReCrossStoreCoop(decideTarget.coop.id, decideTarget.action, reason);
            toast.success("跨店联卖状态已更新");
            setDecideTarget(null);
            await loadGroupData();
          } catch (e) {
            toast.error(errMsg(e, "更新跨店联卖状态失败"));
          }
        }}
      />
    </section>
  );
}
