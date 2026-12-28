import ReMobileDailyActionsCard from "@/components/real-estate/ReMobileDailyActionsCard";
import { useCallback, useMemo, useRef, useState } from "react";
import Taro, { useLoad } from "@tarojs/taro";
import { Button, Text, View } from "@tarojs/components";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReStaffPicker from "@/components/real-estate/ReStaffPicker";
import {
  apiDecideReSubtreeApproval,
  apiDropReSubtreeOpportunities,
  apiGetReCockpitOrgTree,
  apiGetReCockpitOverview,
  apiGetReSubtreeDossier,
  apiGetReSubtreeFinanceLedger,
  apiGetReSubtreeRiskAudit,
  apiListReSubtreeApprovals,
  apiListReSubtreeOpportunities,
  apiListReSubtreePeers,
  apiReassignReSubtreeOpportunities,
  type MobileSubtreePeriod
} from "@/services/real-estate";
import { hasReAction } from "@/utils/re-navigation";
import { useEstatePageAccess } from "@/utils/re-page-access";
import { formatUserDisplayName } from "@/utils/dict";
import { opportunityStageLabel } from "../../../../shared/real-estate/follow-up-history";
import "./team.scss";

type TeamTab = "overview" | "approvals" | "opportunities" | "finance" | "risk";

const PERIODS: Array<{ label: string; value: MobileSubtreePeriod }> = [
  { label: "今日", value: "DAY" },
  { label: "本周", value: "WEEK" },
  { label: "本月", value: "MONTH" },
  { label: "本季", value: "QUARTER" },
  { label: "本年", value: "YEAR" }
];

const AUDIT_ACTION_LABELS: Record<string, string> = {
  UPDATE_OPPORTUNITY: "更新商机资料",
  UPDATE_OPPORTUNITY_VISIBILITY: "调整商机可见范围",
  LEAD_DISPATCH: "公司客资派单",
  LEAD_DISPATCHED: "收到公司派单",
  OPPORTUNITY_DROP_TO_POOL: "商机退回公海",
  SUBTREE_DROP_POOL: "团队退回公海",
  SUBTREE_REASSIGN_OPPS: "团队改派商机",
  SUBTREE_OFFBOARD_HANDOVER: "离职交接",
  SUBTREE_SET_PERSONAL_TARGET: "设置个人目标",
  SUBTREE_CREATE_DEPT: "新建部门",
  SUBTREE_TRANSFER_DEPT: "部门划转",
  PLAIN_PHONE_RATE_ALERT: "高频查号预警",
  PHONE_STEPUP_CONFIRMED: "核验明文号码",
  PHONE_STEPUP_FAILURE: "明文查号核验失败",
  EXPORT_COMMISSION_LEDGER: "导出佣金台账",
  EXPORT_LEGAL_VOUCHER: "导出法务凭证",
  COMMISSION_CLAWBACK: "佣金冲回",
  UNIT_STATUS_CHANGE: "房源状态变更",
  PRICE_CHANGE: "调价折扣变更",
  DECIDE_SWAP: "审批换房",
  REVIEW_ORDER_AMENDMENT: "复核成交变更",
  FINANCE_REVIEW: "财务审批",
  FILING_ADJUDICATE: "报备裁定",
  RESOLVE_INVENTORY_CONFLICT: "处理销控冲突",
  PROJECT_UPSERT: "更新楼盘资料",
  MERGE_CUSTOMERS: "合并客户档案",
  UNMERGE_CUSTOMERS: "拆分客户档案",
  PIPL_ANONYMIZE_MEMBER: "客户隐私匿名化",
  AI_DEAL_COPILOT: "AI 成交副驾驶",
  AI_ADVISOR_COPILOT: "AI 顾问副驾驶",
  AI_SMART_MATCH: "AI 智能配房",
  AI_EXECUTIVE_BRIEF: "AI 经营简报",
  AI_ASK_DATA: "AI 经营问数",
  AI_BUYER_PROPOSAL: "AI 专属置业方案",
  AI_COMPLIANCE_AUDIT: "AI 合规质检",
  AI_PARSE_PROJECT_MATERIALS: "AI 解析楼盘资料"
};

const QUADRANT_LABELS: Record<string, string> = {
  STAR: "明星标杆",
  COACH: "高带看低转化·需陪访",
  DISPATCH: "低带看缺客源·需派单",
  STEADY: "稳步跟进"
};

function fmtPct(v?: number | null) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "--";
  return `${Number(v)}%`;
}

function fmtIsoDate(v?: string | null) {
  if (!v) return "-";
  return String(v).replace("T", " ").slice(0, 19);
}

function formatAuditAction(label?: string | null) {
  const raw = String(label || "").trim();
  if (!raw) return "敏感操作";
  return AUDIT_ACTION_LABELS[raw.toUpperCase()] || raw;
}

function formatQuadrant(tag?: string | null) {
  const raw = String(tag || "").trim();
  if (!raw) return "稳步跟进";
  return QUADRANT_LABELS[raw.toUpperCase()] || raw;
}

function money(v?: number | null) {
  const n = Number(v || 0);
  if (Math.abs(n) >= 10000) return `¥${(n / 10000).toFixed(2)}万`;
  return `¥${n.toLocaleString()}`;
}

function deltaText(v?: number | null) {
  const n = Number(v ?? 0);
  if (n > 0) return `↑ +${n}%`;
  if (n < 0) return `↓ ${n}%`;
  return "持平";
}

function readInitialParams(): Record<string, string | undefined> {
  try {
    return (Taro.getCurrentInstance()?.router?.params || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

export default function RealEstateTeamPage() {
  const initP = useMemo(() => readInitialParams(), []);
  const initTab = (
    ["overview", "approvals", "opportunities", "finance", "risk"].includes(String(initP?.tab || ""))
      ? String(initP?.tab)
      : "overview"
  ) as TeamTab;

  const [tab, setTab] = useState<TeamTab>(initTab);
  const [periodType, setPeriodType] = useState<MobileSubtreePeriod>("MONTH");
  const [selectedDeptId, setSelectedDeptId] = useState<number | undefined>(undefined);
  const [selectedUserId, setSelectedUserId] = useState<number | undefined>(undefined);
  const [selectedTargetName, setSelectedTargetName] = useState("我的管辖范围");

  const [, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, setOrgTree] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);
  const [dossier, setDossier] = useState<any>(null);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [financeLedger, setFinanceLedger] = useState<any>(null);
  const [riskAudit, setRiskAudit] = useState<any>(null);
  const [peers, setPeers] = useState<any[]>([]);
  const [reassigningOpp, setReassigningOpp] = useState<any>(null);
  const [reassignTargetUserId, setReassignTargetUserId] = useState<number | null>(null);

  const tabRef = useRef(tab);
  const periodRef = useRef(periodType);
  const deptRef = useRef(selectedDeptId);
  const userRef = useRef(selectedUserId);
  const overdueRef = useRef(overdueOnly);
  tabRef.current = tab;
  periodRef.current = periodType;
  deptRef.current = selectedDeptId;
  userRef.current = selectedUserId;
  overdueRef.current = overdueOnly;

  const canTeam = hasReAction("team");
  const formattedPeers = useMemo(
    () => peers.map((p: any) => ({ ...p, userName: formatUserDisplayName(p?.userName, "同事") })),
    [peers]
  );

  const scopeQuery = useCallback(
    (override?: { userId?: number; deptId?: number; periodType?: MobileSubtreePeriod }) => {
      const uid = override && "userId" in override ? override.userId : userRef.current;
      const did = override && "deptId" in override ? override.deptId : deptRef.current;
      const pt = override?.periodType ?? periodRef.current;
      return uid ? { userId: uid, periodType: pt } : { deptId: did, periodType: pt };
    },
    []
  );

  const loadOpportunities = useCallback(async (nextOverdue?: boolean) => {
    const res = await apiListReSubtreeOpportunities({
      deptId: userRef.current ? undefined : deptRef.current,
      userId: userRef.current,
      overdueOnly: nextOverdue ?? overdueRef.current
    });
    setOpportunities(res || []);
  }, []);

  const loadFinance = useCallback(async () => {
    const res = await apiGetReSubtreeFinanceLedger(scopeQuery());
    setFinanceLedger(res);
  }, [scopeQuery]);

  const loadRisk = useCallback(async () => {
    const res = await apiGetReSubtreeRiskAudit(scopeQuery());
    setRiskAudit(res);
  }, [scopeQuery]);

  const loadAll = useCallback(
    async (override?: { userId?: number; deptId?: number; periodType?: MobileSubtreePeriod }) => {
      const uid = override && "userId" in override ? override.userId : userRef.current;
      const did = override && "deptId" in override ? override.deptId : deptRef.current;
      const pt = override?.periodType ?? periodRef.current;
      const sq = uid ? { userId: uid, periodType: pt } : { deptId: did, periodType: pt };
      setLoading(true);
      try {
        const month = new Date().toISOString().slice(0, 7);
        const [tree, ov, ds, aps, peerList] = await Promise.all([
          apiGetReCockpitOrgTree(),
          apiGetReCockpitOverview(did, month),
          apiGetReSubtreeDossier(sq),
          apiListReSubtreeApprovals(uid ? { userId: uid } : { deptId: did }),
          apiListReSubtreePeers()
        ]);
        setOrgTree(tree);
        setOverview(ov);
        setDossier(ds);
        setApprovals(aps || []);
        setPeers(peerList || []);
        if (!uid && ov?.activeDeptName) {
          setSelectedTargetName(ov.activeDeptName);
        }
        if (tabRef.current === "opportunities") {
          const ops = await apiListReSubtreeOpportunities({
            deptId: uid ? undefined : did,
            userId: uid,
            overdueOnly: overdueRef.current
          });
          setOpportunities(ops || []);
        }
        if (tabRef.current === "finance") {
          setFinanceLedger(await apiGetReSubtreeFinanceLedger(sq));
        }
        if (tabRef.current === "risk") {
          setRiskAudit(await apiGetReSubtreeRiskAudit(sq));
        }
      } catch (err: any) {
        void Taro.showToast({ title: err?.message || "加载穿透管理数据失败", icon: "none" });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useLoad((params) => {
    if (params?.tab && ["overview", "approvals", "opportunities", "finance", "risk"].includes(params.tab)) {
      const next = params.tab as TeamTab;
      tabRef.current = next;
      setTab(next);
    }
  });

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess("team", () => {
    void loadAll();
  });

  const switchTab = (next: TeamTab) => {
    tabRef.current = next;
    setTab(next);
    if (next === "approvals") {
      void apiListReSubtreeApprovals(
        userRef.current ? { userId: userRef.current } : { deptId: deptRef.current }
      )
        .then((aps) => setApprovals(aps || []))
        .catch(() => undefined);
    }
    if (next === "opportunities") void loadOpportunities();
    if (next === "finance") void loadFinance();
    if (next === "risk") void loadRisk();
  };

  const switchPeriod = (p: MobileSubtreePeriod) => {
    periodRef.current = p;
    setPeriodType(p);
    void loadAll({ periodType: p });
  };

  const focusDept = (deptId?: number, name?: string) => {
    userRef.current = undefined;
    deptRef.current = deptId;
    setSelectedUserId(undefined);
    setSelectedDeptId(deptId);
    setSelectedTargetName(name || "全管辖范围");
    void loadAll({ userId: undefined, deptId });
  };

  const focusUser = (userId: number, userName: string) => {
    userRef.current = userId;
    setSelectedUserId(userId);
    setSelectedTargetName(`${formatUserDisplayName(userName, "团队成员")}（个人）`);
    void loadAll({ userId });
  };

  const handleApproval = async (item: any, approved: boolean) => {
    setBusy(true);
    try {
      const res = await apiDecideReSubtreeApproval({
        itemType: item.itemType,
        itemId: item.itemId,
        approved,
        comment: approved ? "掌上直批通过" : "掌上直批驳回"
      });
      void Taro.showToast({ title: res?.message || "已处理", icon: "success" });
      await loadAll();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "审批失败", icon: "none" });
    } finally {
      setBusy(false);
    }
  };

  const handleReassignOpp = (opp: any) => {
    if (!peers.length) {
      void Taro.showToast({ title: "暂无可改派同事", icon: "none" });
      return;
    }
    setReassigningOpp(opp);
    setReassignTargetUserId(null);
  };

  const confirmTeamReassign = async () => {
    if (!reassigningOpp || !reassignTargetUserId) {
      void Taro.showToast({ title: "请先搜索并选择接办同事", icon: "none" });
      return;
    }
    try {
      const res = await apiReassignReSubtreeOpportunities({
        opportunityIds: [reassigningOpp.id],
        targetUserId: reassignTargetUserId,
        reason: "掌上穿透改派"
      });
      void Taro.showToast({ title: res?.message || "改派成功", icon: "success" });
      setReassigningOpp(null);
      setReassignTargetUserId(null);
      await loadOpportunities();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "改派失败", icon: "none" });
    }
  };

  const handleDropOpp = async (opp: any) => {
    try {
      const res = await apiDropReSubtreeOpportunities({
        opportunityIds: [opp.id],
        reason: "掌上穿透退回公海"
      });
      void Taro.showToast({ title: res?.message || "已退回公海", icon: "success" });
      await loadOpportunities();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "退海失败", icon: "none" });
    }
  };

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page re-team-page">
      <ReMobileNav active="team" title="掌上穿透管理" />

      <View className="re-card re-hero-card">
        <View className="re-hero-top">
          <View>
            <Text className="re-target-name">{selectedTargetName}</Text>
            {dossier && (
              <Text className="re-meta">
                {dossier.startDate} ~ {dossier.endDate}
              </Text>
            )}
          </View>
          {(selectedUserId || selectedDeptId) && (
            <Button className="re-mini-pill" onClick={() => focusDept(undefined, "全管辖范围")}>
              返回上级
            </Button>
          )}
        </View>
        <View className="re-period-row">
          {PERIODS.map((p) => (
            <Button
              key={p.value}
              className={`re-period-btn ${periodType === p.value ? "active" : ""}`}
              onClick={() => switchPeriod(p.value)}
            >
              {p.label}
            </Button>
          ))}
        </View>
      </View>

      {dossier && (
        <View className="re-kpi-grid">
          <View className="re-kpi-item">
            <Text className="re-kpi-label">签约 GMV</Text>
            <Text className="re-kpi-val primary">{money(dossier.kpis?.signedGmv)}</Text>
            {dossier.comparison && <Text className="re-kpi-sub">{deltaText(dossier.comparison.gmvDeltaPct)}</Text>}
          </View>
          <View className="re-kpi-item">
            <Text className="re-kpi-label">目标达成</Text>
            <Text className="re-kpi-val success">{fmtPct(dossier.kpis?.achievementPct)}</Text>
            <Text className="re-kpi-sub">签约 {dossier.kpis?.signedOrders ?? 0} 套</Text>
          </View>
          <View className="re-kpi-item">
            <Text className="re-kpi-label">实收回款</Text>
            <Text className="re-kpi-val">{money(dossier.kpis?.cashReceived)}</Text>
            {dossier.comparison && <Text className="re-kpi-sub">{deltaText(dossier.comparison.cashDeltaPct)}</Text>}
          </View>
          <View className="re-kpi-item">
            <Text className="re-kpi-label">带看量</Text>
            <Text className="re-kpi-val">{dossier.kpis?.periodVisits ?? 0}</Text>
            <Text className="re-kpi-sub">转化 {fmtPct(dossier.kpis?.conversionPct)}</Text>
          </View>
          <View className="re-kpi-item">
            <Text className="re-kpi-label">跟进勤奋度</Text>
            <Text className="re-kpi-val">{dossier.kpis?.followUpCount}</Text>
            <Text className="re-kpi-sub">有效 {dossier.kpis?.effectiveFollowUps}</Text>
          </View>
          <View className="re-kpi-item">
            <Text className="re-kpi-label">逾期预警客</Text>
            <Text className="re-kpi-val danger">{dossier.kpis?.overdueOpportunities}</Text>
            <Text className="re-kpi-sub">活跃 {dossier.kpis?.activeOpportunities}</Text>
          </View>
        </View>
      )}

      <View className="re-tabs-row">
        <Button className={`re-tab-btn ${tab === "overview" ? "active" : ""}`} onClick={() => switchTab("overview")}>
          团队成员
        </Button>
        <Button className={`re-tab-btn ${tab === "approvals" ? "active" : ""}`} onClick={() => switchTab("approvals")}>
          待批({approvals.length})
        </Button>
        <Button
          className={`re-tab-btn ${tab === "opportunities" ? "active" : ""}`}
          onClick={() => switchTab("opportunities")}
        >
          商机救单
        </Button>
        <Button className={`re-tab-btn ${tab === "finance" ? "active" : ""}`} onClick={() => switchTab("finance")}>
          回款佣金
        </Button>
        <Button className={`re-tab-btn ${tab === "risk" ? "active" : ""}`} onClick={() => switchTab("risk")}>
          风控审计
        </Button>
      </View>

      {tab === "overview" && (
        <View>
          {hasReAction("query") && (canTeam || hasReAction("manage")) && (
            <ReMobileDailyActionsCard key={String(selectedDeptId) + "-" + selectedUserId}
              team deptId={selectedDeptId} userId={selectedUserId} />
          )}
          {Boolean(overview?.childNodes?.length) && (
            <View className="re-card">
              <Text className="re-sec-title">下级组织（点击穿透查看）</Text>
              {(overview.childNodes || []).map((node: any) => (
                <View
                  key={node.deptId}
                  className="re-list-row"
                  onClick={() => focusDept(node.deptId, node.deptName)}
                >
                  <View>
                    <Text className="re-row-main">
                      {node.deptName}（{node.memberCount}人）
                    </Text>
                    <Text className="re-meta">
                      活跃 {node.activeOpportunities} · 逾期 {node.overdueOpportunities} · 带看 {node.periodVisits}
                    </Text>
                  </View>
                  <View className="re-row-right">
                    <Text className="re-money">{money(node.signedGmv)}</Text>
                    <Text className="re-meta">达成 {fmtPct(node.achievementPct)}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          <View className="re-card">
            <Text className="re-sec-title">团队成员（点击姓名查看个人业绩）</Text>
            {(overview?.memberRankings || []).map((m: any) => (
              <View key={m.userId} className="re-list-row" onClick={() => focusUser(m.userId, m.userName)}>
                <View>
                  <Text className="re-row-main">
                    {formatUserDisplayName(m.userName, "团队成员")} · {m.deptName}
                  </Text>
                  <Text className="re-meta">
                    活跃 {m.activeOpportunities ?? 0} · 逾期 {m.overdueOpportunities ?? 0} · {formatQuadrant(m.quadrantTag)}
                  </Text>
                </View>
                <View className="re-row-right">
                  <Text className="re-money">{money(m.signedGmv)}</Text>
                  <Text className="re-meta">带看 {m.periodVisits}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {tab === "approvals" && (
        <View className="re-card">
          <Text className="re-sec-title">待我审批（{approvals.length}）</Text>
          {!approvals.length && <Text className="re-meta">当前范围内暂无待审批事项</Text>}
          {approvals.map((ap) => (
            <View key={`${ap.itemType}-${ap.itemId}`} className="re-item-card">
              <Text className="re-row-main">{ap.title}</Text>
              <Text className="re-meta">
                申请人：{formatUserDisplayName(ap.applicantName, "经办人员")} · {ap.deptName}
              </Text>
              <Text className="re-meta">{ap.summary}</Text>
              {canTeam && (
                <View className="re-btn-row">
                  <Button
                    className="re-act-btn primary"
                    disabled={busy}
                    onClick={() => void handleApproval(ap, true)}
                  >
                    同意
                  </Button>
                  <Button
                    className="re-act-btn danger"
                    disabled={busy}
                    onClick={() => void handleApproval(ap, false)}
                  >
                    驳回
                  </Button>
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      {tab === "opportunities" && (
        <View className="re-card">
          <View className="re-hero-top" style={{ marginBottom: "10px" }}>
            <Text className="re-sec-title" style={{ marginBottom: 0 }}>
              在手商机（{opportunities.length}）
            </Text>
            <Button
              className="re-mini-pill"
              onClick={() => {
                const next = !overdueOnly;
                overdueRef.current = next;
                setOverdueOnly(next);
                void loadOpportunities(next);
              }}
            >
              {overdueOnly ? "显示全部" : "仅看逾期"}
            </Button>
          </View>

          {reassigningOpp && (
            <View className="re-reassign-box">
              <Text className="re-row-main">改派商机：{reassigningOpp.title}</Text>
              <Text className="re-meta" style={{ marginBottom: "8px" }}>
                当前顾问：{formatUserDisplayName(reassigningOpp.ownerUserName, "未分配")}
              </Text>
              <ReStaffPicker
                value={reassignTargetUserId}
                options={formattedPeers}
                title="选择接办同事"
                placeholder="搜索或选择接办同事"
                onChange={(v) => setReassignTargetUserId(v)}
              />
              <View className="re-btn-row">
                <Button className="re-act-btn" onClick={() => setReassigningOpp(null)}>
                  取消
                </Button>
                <Button className="re-act-btn solid" onClick={() => void confirmTeamReassign()}>
                  确认改派
                </Button>
              </View>
            </View>
          )}

          {!opportunities.length && <Text className="re-meta">暂无符合条件的商机</Text>}
          {opportunities.map((o) => (
            <View key={o.id} className="re-item-card">
              <Text className="re-row-main">
                {o.title} {o.overdue ? <Text className="re-danger-tag">[已逾期]</Text> : null}
              </Text>
              <Text className="re-meta">
                顾问：{formatUserDisplayName(o.ownerUserName, "未分配")} · 阶段：{opportunityStageLabel(o.stage)}
              </Text>
              {canTeam && (
                <View className="re-btn-row">
                  <Button className="re-act-btn primary" onClick={() => handleReassignOpp(o)}>
                    改派同事
                  </Button>
                  <Button className="re-act-btn danger" onClick={() => void handleDropOpp(o)}>
                    退回公海
                  </Button>
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      {tab === "finance" && (
        <View className="re-card">
          <Text className="re-sec-title">回款与佣金概览</Text>
          {financeLedger && (
            <View className="re-fin-summary">
              <Text className="re-meta">
                时段实收：{money(financeLedger.confirmedCash)} · 逾期未收：{money(financeLedger.overdueReceivable)}（
                {financeLedger.overdueScheduleCount}笔）
              </Text>
              <Text className="re-meta">
                计提佣金：{money(financeLedger.accruedCommission)} · 已发：{money(financeLedger.paidCommission)} · 冲回：
                {money(financeLedger.clawbackCommission)}
              </Text>
            </View>
          )}
          <Text className="re-sec-title" style={{ marginTop: "10px" }}>
            逾期未回款明细
          </Text>
          {!(financeLedger?.overdueSchedules?.length) && <Text className="re-meta">当前无逾期未回款分期</Text>}
          {(financeLedger?.overdueSchedules || []).map((s: any) => (
            <View key={s.id} className="re-item-card">
              <Text className="re-row-main">
                {s.projectName} · {s.orderNo}
              </Text>
              <Text className="re-meta">
                顾问：{formatUserDisplayName(s.ownerName, "未分配")} · 未收 {money(s.unpaidAmount)} · 逾期 {s.overdueDays} 天
              </Text>
            </View>
          ))}
        </View>
      )}

      {tab === "risk" && (
        <View className="re-card">
          <Text className="re-sec-title">防飞单风控审计</Text>
          {riskAudit && (
            <View className="re-fin-summary">
              <Text className="re-meta">
                审计总数 {riskAudit.totalEvents} · 明文查号/导出 {riskAudit.phoneRevealCount} · 改派退海{" "}
                {riskAudit.poolDropCount} · 调价折扣 {riskAudit.priceChangeCount}
              </Text>
            </View>
          )}
          {!(riskAudit?.events?.length) && <Text className="re-meta">该时段暂无敏感操作审计记录</Text>}
          {(riskAudit?.events || []).map((ev: any) => (
            <View key={ev.id} className="re-item-card">
              <Text className="re-row-main">
                [{ev.riskLevel === "HIGH" ? "高危" : ev.riskLevel === "MEDIUM" ? "中危" : "常规"}]{" "}
                {formatAuditAction(ev.actionLabel || ev.actionType)}
              </Text>
              <Text className="re-meta">
                操作人：{formatUserDisplayName(ev.actorUserName, "系统")} · {fmtIsoDate(ev.createdAt)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
