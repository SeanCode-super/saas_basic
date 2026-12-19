import { useCallback, useMemo, useRef, useState } from "react";
import Taro, { usePullDownRefresh } from "@tarojs/taro";
import { Button, Input, ScrollView, Text, Textarea, View } from "@tarojs/components";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReStaffPicker from "@/components/real-estate/ReStaffPicker";
import {
  apiDispatchReCompanyLead,
  apiGetReDispatchLedger,
  apiListReDispatchTargets,
  apiNudgeReDispatchedLead,
  apiReassignReDispatchedLead,
  type ReMobileDispatchLedger,
  type ReMobileDispatchRow,
  type ReMobileDispatchTarget
} from "@/services/real-estate";
import { mobileWorkUrl } from "@/utils/re-navigation";
import { useEstatePageAccess } from "@/utils/re-page-access";
import "./dispatch.scss";

type FilterStatus = "ALL" | "UNCONTACTED" | "ACTIVE" | "OVERDUE" | "DEAL";

const STAGE_LABEL_MAP: Record<string, string> = {
  NEW: "新客建档",
  CONTACTED: "已联系",
  QUALIFIED: "需求明确",
  VISITED: "已到访",
  NEGOTIATING: "谈价逼定",
  SUBSCRIBED: "已认购",
  SIGNED: "已签约",
  LOST: "已流失"
};

const FILTER_PILLS: Array<{ key: FilterStatus; label: string }> = [
  { key: "ALL", label: "全部" },
  { key: "UNCONTACTED", label: "待首联" },
  { key: "ACTIVE", label: "跟进中" },
  { key: "OVERDUE", label: "已逾期" },
  { key: "DEAL", label: "已成交" }
];

function stageText(stage?: string) {
  return STAGE_LABEL_MAP[(stage || "").toUpperCase()] || stage || "跟进中";
}

export default function RealEstateDispatchPage() {
  const [loading, setLoading] = useState(false);
  const [ledger, setLedger] = useState<ReMobileDispatchLedger | null>(null);
  const [targets, setTargets] = useState<ReMobileDispatchTarget[]>([]);
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("ALL");

  const [showDispatchForm, setShowDispatchForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedTargetUserId, setSelectedTargetUserId] = useState<number | null>(null);
  const [form, setForm] = useState({
    customerSalutation: "",
    customerMobile: "",
    title: "",
    originalSource: "安居客/贝壳线索",
    budgetMin: "",
    budgetMax: "",
    nextAction: "24小时内电话回访并邀约到访",
    dispatchNote: ""
  });

  const [reassignTargetRow, setReassignTargetRow] = useState<ReMobileDispatchRow | null>(null);
  const [reassignTargetUserId, setReassignTargetUserId] = useState<number | null>(null);
  const [reassignReason, setReassignReason] = useState("");
  const [reassigning, setReassigning] = useState(false);

  const ledgerRef = useRef(ledger);
  ledgerRef.current = ledger;

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ledgerRes, targetsRes] = await Promise.all([
        apiGetReDispatchLedger(),
        apiListReDispatchTargets().catch(() => [] as ReMobileDispatchTarget[])
      ]);
      setLedger(ledgerRes || null);
      setTargets(Array.isArray(targetsRes) ? targetsRes : []);
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "加载客资台账失败", icon: "none" });
    } finally {
      setLoading(false);
    }
  }, []);

  const { state: estateAccess, retry: retryAccess } = useEstatePageAccess("dispatch", (firstOpen) => {
    if (firstOpen || !ledgerRef.current) {
      void loadAll();
    }
  });

  usePullDownRefresh(async () => {
    await loadAll();
    Taro.stopPullDownRefresh();
  });

  const filteredItems = useMemo(() => {
    const rows = ledger?.items || [];
    const kw = keyword.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter === "UNCONTACTED" && row.followUpCount > 0) return false;
      if (
        statusFilter === "ACTIVE" &&
        (row.followUpCount === 0 || row.stage === "SIGNED" || row.stage === "LOST")
      ) {
        return false;
      }
      if (statusFilter === "OVERDUE" && !row.overdue) return false;
      if (statusFilter === "DEAL" && row.stage !== "SUBSCRIBED" && row.stage !== "SIGNED") return false;
      if (!kw) return true;
      const hay =
        `${row.title || ""} ${row.ownerUserName || ""} ${row.ownerDeptName || ""} ${row.dispatcherUserName || ""} ${row.sourceChannel || ""}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [keyword, ledger, statusFilter]);

  const submitDispatch = async () => {
    const target = targets.find((t) => t.userId === selectedTargetUserId);
    if (!target) {
      void Taro.showToast({ title: "请选择接收销售顾问", icon: "none" });
      return;
    }
    if (!form.customerSalutation.trim()) {
      void Taro.showToast({ title: "请填写客户称呼", icon: "none" });
      return;
    }
    setSubmitting(true);
    try {
      const minVal = form.budgetMin.trim() ? Number(form.budgetMin) : undefined;
      const maxVal = form.budgetMax.trim() ? Number(form.budgetMax) : undefined;
      const res = await apiDispatchReCompanyLead({
        targetUserId: target.userId,
        customerSalutation: form.customerSalutation.trim(),
        customerMobile: form.customerMobile.trim() || undefined,
        title: form.title.trim() || undefined,
        originalSource: form.originalSource.trim() || undefined,
        budgetMin: Number.isFinite(minVal as number) ? minVal : undefined,
        budgetMax: Number.isFinite(maxVal as number) ? maxVal : undefined,
        nextAction: form.nextAction.trim() || undefined,
        dispatchNote: form.dispatchNote.trim() || undefined
      });
      void Taro.showToast({ title: res?.message || `已派单给 ${target.userName}`, icon: "success" });
      setShowDispatchForm(false);
      setForm((prev) => ({
        ...prev,
        customerSalutation: "",
        customerMobile: "",
        title: "",
        budgetMin: "",
        budgetMax: "",
        dispatchNote: ""
      }));
      setSelectedTargetUserId(null);
      await loadAll();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "派单失败", icon: "none" });
    } finally {
      setSubmitting(false);
    }
  };

  const openReassign = (row: ReMobileDispatchRow) => {
    setReassignTargetRow(row);
    setReassignTargetUserId(null);
    setReassignReason("");
  };

  const confirmReassign = async () => {
    if (!reassignTargetRow) return;
    const target = targets.find((t) => t.userId === reassignTargetUserId);
    if (!target) {
      void Taro.showToast({ title: "请选择新接收人", icon: "none" });
      return;
    }
    setReassigning(true);
    try {
      const res = await apiReassignReDispatchedLead(reassignTargetRow.opportunityId, {
        targetUserId: target.userId,
        reason: reassignReason.trim() || "管理层重新调配客资"
      });
      void Taro.showToast({ title: res?.message || `已改派给 ${target.userName}`, icon: "success" });
      setReassignTargetRow(null);
      await loadAll();
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "改派失败", icon: "none" });
    } finally {
      setReassigning(false);
    }
  };

  const nudgeRow = async (row: ReMobileDispatchRow) => {
    try {
      const res = await apiNudgeReDispatchedLead(row.opportunityId, {
        message: `请尽快跟进公司下发客资「${row.title}」并更新跟进记录`
      });
      void Taro.showToast({ title: res?.message || `已催办 ${row.ownerUserName}`, icon: "success" });
    } catch (err: any) {
      void Taro.showToast({ title: err?.message || "催办失败", icon: "none" });
    }
  };

  const openProgress = (row: ReMobileDispatchRow) => {
    void Taro.navigateTo({
      url: mobileWorkUrl("customers", "opportunities", row.opportunityId)
    });
  };

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page dp-page">
      <ReMobileNav active="dispatch" title="客资管理" />

      <View className="dp-header">
        <View className="dp-header-meta">
          <Text className="dp-sub-label">派单追踪</Text>
          {ledger && <Text className="dp-sub-count">共 {ledger.totalDispatched} 条</Text>}
        </View>
        <Button className="dp-primary-btn" onClick={() => setShowDispatchForm((v) => !v)}>
          {showDispatchForm ? "收起派单" : "+ 下发客资"}
        </Button>
      </View>

      {ledger && (
        <View className="dp-kpi-grid">
          <View className="dp-kpi-card">
            <Text className="dp-kpi-label">总派单</Text>
            <Text className="dp-kpi-val blue">{ledger.totalDispatched}</Text>
          </View>
          <View className="dp-kpi-card">
            <Text className="dp-kpi-label">今日下发</Text>
            <Text className="dp-kpi-val">{ledger.todayDispatched}</Text>
          </View>
          <View className="dp-kpi-card">
            <Text className="dp-kpi-label">待首联</Text>
            <Text className="dp-kpi-val orange">{ledger.uncontactedCount}</Text>
          </View>
          <View className="dp-kpi-card">
            <Text className="dp-kpi-label">跟进中</Text>
            <Text className="dp-kpi-val blue">{ledger.activeFollowingCount}</Text>
          </View>
          <View className="dp-kpi-card">
            <Text className="dp-kpi-label">已逾期</Text>
            <Text className="dp-kpi-val red">{ledger.overdueCount}</Text>
          </View>
          <View className="dp-kpi-card">
            <Text className="dp-kpi-label">已成交</Text>
            <Text className="dp-kpi-val green">{ledger.dealCount}</Text>
          </View>
        </View>
      )}

      {showDispatchForm && (
        <View className="dp-form-card">
          <Text className="dp-section-title">下发公司客资</Text>
          <ReStaffPicker
            value={selectedTargetUserId}
            options={targets}
            title="选择接收销售顾问"
            placeholder="搜索或选择接收销售顾问（必选）"
            onChange={(v) => setSelectedTargetUserId(v)}
          />
          <Input
            value={form.customerSalutation}
            className="dp-input"
            placeholder="客户称呼（必填，如：张先生）"
            onInput={(e) => setForm((f) => ({ ...f, customerSalutation: e.detail.value }))}
          />
          <Input
            value={form.customerMobile}
            className="dp-input"
            type="number"
            placeholder="客户手机号（选填，自动加密脱敏）"
            onInput={(e) => setForm((f) => ({ ...f, customerMobile: e.detail.value }))}
          />
          <Input
            value={form.title}
            className="dp-input"
            placeholder="购房需求标题（选填，如：海淀改善四居）"
            onInput={(e) => setForm((f) => ({ ...f, title: e.detail.value }))}
          />
          <Input
            value={form.originalSource}
            className="dp-input"
            placeholder="来源渠道（如：安居客/贝壳/直播间）"
            onInput={(e) => setForm((f) => ({ ...f, originalSource: e.detail.value }))}
          />
          <View className="dp-row-2">
            <Input
              value={form.budgetMin}
              className="dp-input"
              type="digit"
              placeholder="最低预算(万)"
              onInput={(e) => setForm((f) => ({ ...f, budgetMin: e.detail.value }))}
            />
            <Input
              value={form.budgetMax}
              className="dp-input"
              type="digit"
              placeholder="最高预算(万)"
              onInput={(e) => setForm((f) => ({ ...f, budgetMax: e.detail.value }))}
            />
          </View>
          <Input
            value={form.nextAction}
            className="dp-input"
            placeholder="要求首联动作（如：24小时内回访）"
            onInput={(e) => setForm((f) => ({ ...f, nextAction: e.detail.value }))}
          />
          <Textarea
            value={form.dispatchNote}
            className="dp-textarea"
            placeholder="派单说明 / 客户背景备注（选填）"
            onInput={(e) => setForm((f) => ({ ...f, dispatchNote: e.detail.value }))}
          />
          <Button className="dp-submit-btn" disabled={submitting} onClick={() => void submitDispatch()}>
            {submitting ? "正在下发..." : "确认下发并通知销售"}
          </Button>
        </View>
      )}

      <View className="dp-search-row">
        <Input
          value={keyword}
          className="dp-search-input"
          placeholder="搜索需求标题 / 负责销售 / 部门 / 来源"
          onInput={(e) => setKeyword(e.detail.value)}
        />
        <Button className="dp-refresh-btn" onClick={() => void loadAll()}>
          刷新
        </Button>
      </View>

      <ScrollView scrollX className="dp-pills">
        <View className="dp-pills-inner">
          {FILTER_PILLS.map((pill) => (
            <Button
              key={pill.key}
              className={`dp-pill ${statusFilter === pill.key ? "active" : ""}`}
              onClick={() => setStatusFilter(pill.key)}
            >
              {pill.label}
            </Button>
          ))}
        </View>
      </ScrollView>

      {reassignTargetRow && (
        <View className="dp-form-card dp-reassign-card">
          <Text className="dp-section-title">改派客资：{reassignTargetRow.title}</Text>
          <Text className="dp-meta">当前责任人：{reassignTargetRow.ownerUserName}</Text>
          <ReStaffPicker
            value={reassignTargetUserId}
            options={targets}
            title="选择新接收销售顾问"
            placeholder="搜索或选择新接收销售顾问"
            onChange={(v) => setReassignTargetUserId(v)}
          />
          <Input
            value={reassignReason}
            className="dp-input"
            placeholder="改派原因（选填，如：原顾问休假/超期未跟进）"
            onInput={(e) => setReassignReason(e.detail.value)}
          />
          <View className="dp-row-2">
            <Button className="dp-cancel-btn" onClick={() => setReassignTargetRow(null)}>
              取消
            </Button>
            <Button className="dp-submit-btn" disabled={reassigning} onClick={() => void confirmReassign()}>
              {reassigning ? "改派中..." : "确认改派"}
            </Button>
          </View>
        </View>
      )}

      {loading && !ledger ? (
        <View className="dp-empty">正在加载派单台账...</View>
      ) : !filteredItems.length ? (
        <View className="dp-empty">当前筛选条件下暂无公司派单记录</View>
      ) : null}

      {filteredItems.map((row) => (
        <View key={row.opportunityId} className="dp-card">
          <View className="dp-card-top">
            <Text className="dp-card-title">{row.title}</Text>
            <View className="dp-badges">
              {row.overdue && <Text className="dp-tag red">已逾期</Text>}
              <Text className="dp-tag blue">{stageText(row.stage)}</Text>
            </View>
          </View>

          <View className="dp-meta-grid">
            <Text className="dp-meta">
              归属销售：{row.ownerUserName}
              {row.ownerDeptName ? ` · ${row.ownerDeptName}` : ""}
            </Text>
            <Text className="dp-meta">
              派单人：{row.dispatcherUserName || "-"} · {row.dispatchedAt ? String(row.dispatchedAt).replace("T", " ").slice(0, 16) : "-"}
            </Text>
            <Text className="dp-meta">
              来源：{row.sourceChannel || "公司资源下发"} · 跟进 {row.followUpCount} 次 · 带看 {row.visitCount} 次
            </Text>
            {row.lastFollowUpSummary ? (
              <Text className="dp-summary">最新跟进：{row.lastFollowUpSummary}</Text>
            ) : row.nextAction ? (
              <Text className="dp-summary">待办动作：{row.nextAction}</Text>
            ) : null}
          </View>

          <View className="dp-actions">
            <Button className="dp-act-btn warn" onClick={() => void nudgeRow(row)}>
              催办
            </Button>
            <Button className="dp-act-btn" onClick={() => openReassign(row)}>
              改派
            </Button>
            <Button className="dp-act-btn primary" onClick={() => openProgress(row)}>
              查看链路
            </Button>
          </View>
        </View>
      ))}
    </View>
  );
}
