import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Text, Textarea, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileSheet } from "@/components/ui/MobileSheet";
import {
  mobileApi,
  type MobileWorkflowAiReview,
  type MobileWorkflowInstanceDetail,
  type MobileWorkflowTask
} from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatUserDisplayName } from "@/utils/dict";
import { formatMobileTime, localizeWorkflowStatus, workflowStatusTagClass } from "@/utils/mobileFormat";
import { getCurrentMobileUser, useMobileUser } from "@/utils/permissions";
import { workflowAccess } from "@/utils/workflow-access";

type WfTab = "pending" | "completed" | "mine";

const FORM_FIELD_LABELS: Record<string, string> = {
  type: "申请类型",
  priority: "紧急程度",
  reason: "申请事由",
  remark: "备注说明",
  description: "详细说明",
  amount: "申请金额",
  totalAmount: "总金额",
  days: "请假天数",
  leaveDays: "请假天数",
  leaveType: "请假类型",
  startDate: "开始日期",
  endDate: "结束日期",
  startTime: "开始时间",
  endTime: "结束时间",
  destination: "出差地点",
  department: "申请部门",
  projectName: "关联项目",
  itemName: "申领物品",
  quantity: "数量",
  budget: "预算金额",
  expenseType: "费用类型",
  detail: "明细内容"
};

const FORM_VALUE_LABELS: Record<string, string> = {
  EXPENSE: "费用报销",
  PURCHASE: "采购申请",
  LEAVE: "请假申请",
  TRAVEL: "出差申请",
  OVERTIME: "加班申请",
  CONTRACT: "合同审批",
  PAYMENT: "付款申请",
  URGENT: "紧急",
  CRITICAL: "特急",
  HIGH: "高",
  MEDIUM: "普通",
  NORMAL: "普通",
  LOW: "低"
};

function localizeFormValue(val: unknown): string {
  if (typeof val === "object" && val !== null) return JSON.stringify(val);
  const str = String(val).trim();
  return FORM_VALUE_LABELS[str.toUpperCase()] || str;
}

const ACTION_LABELS: Record<string, string> = {
  START: "发起申请",
  SUBMIT: "提交申请",
  AGREE: "审批通过",
  APPROVE: "审批通过",
  REJECT: "驳回申请",
  CANCEL: "撤销申请",
  URGE: "催办提醒",
  TRANSFER: "转交办理",
  DELEGATE: "委派处理",
  ROLLBACK: "退回重审",
  CC: "抄送查阅"
};

function parseFormEntries(jsonStr?: string): Array<{ label: string; value: string }> {
  if (!jsonStr || !jsonStr.trim()) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    return Object.entries(parsed)
      .filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== "")
      .map(([key, val]) => ({
        label: FORM_FIELD_LABELS[key] || key,
        value: localizeFormValue(val)
      }));
  } catch {
    return [{ label: "申请内容", value: jsonStr }];
  }
}

function logDotTone(action?: string): string {
  const key = (action || "").toUpperCase();
  if (key === "REJECT" || key === "CANCEL") return "is-danger";
  if (key === "AGREE" || key === "APPROVE" || key === "COMPLETED") return "is-success";
  if (key === "URGE" || key === "ROLLBACK") return "is-warn";
  return "";
}

function isRunningStatus(status?: string): boolean {
  const key = (status || "").toUpperCase();
  return key === "PENDING" || key === "RUNNING" || key === "IN_PROGRESS" || key === "PROCESSING";
}

export default function WorkflowListPage() {
  const user = useMobileUser();
  const wf = useMemo(() => workflowAccess(user), [user]);
  const allowedTabs = useMemo<Array<{ key: WfTab; label: string }>>(() => {
    const tabs: Array<{ key: WfTab; label: string }> = [];
    if (wf.tasks) {
      tabs.push({ key: "pending", label: "待我审批" });
      tabs.push({ key: "completed", label: "我已办理" });
    }
    if (wf.mine) {
      tabs.push({ key: "mine", label: "我发起的" });
    }
    return tabs;
  }, [wf.tasks, wf.mine]);
  const canView = wf.tasks || wf.mine;

  const [tab, setTab] = useState<WfTab>(() => {
    const initialWf = workflowAccess(getCurrentMobileUser());
    return initialWf.tasks ? "pending" : "mine";
  });
  const [items, setItems] = useState<MobileWorkflowTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 详情抽屉状态
  const [detailVisible, setDetailVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<MobileWorkflowTask | null>(null);
  const [detail, setDetail] = useState<MobileWorkflowInstanceDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [aiReview, setAiReview] = useState<MobileWorkflowAiReview | null>(null);
  const [aiReviewLoading, setAiReviewLoading] = useState(false);

  const activeTab: WfTab = allowedTabs.some((t) => t.key === tab)
    ? tab
    : (allowedTabs[0]?.key ?? "pending");

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.some((t) => t.key === tab)) {
      setTab(allowedTabs[0].key);
    }
  }, [allowedTabs, tab]);

  const loadList = useCallback(async (target: WfTab) => {
    const currentWf = workflowAccess(getCurrentMobileUser());
    if (!currentWf.tasks && !currentWf.mine) {
      setItems([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    const resolvedTarget: WfTab =
      (target === "pending" || target === "completed") && !currentWf.tasks
        ? "mine"
        : target === "mine" && !currentWf.mine
          ? "pending"
          : target;
    setLoading(true);
    setLoadError(null);
    try {
      const data =
        resolvedTarget === "pending"
          ? await mobileApi.pendingTasks()
          : resolvedTarget === "completed"
            ? await mobileApi.completedTasks()
            : await mobileApi.myInstances();
      setItems(data || []);
    } catch (err) {
      setItems([]);
      setLoadError(err instanceof Error ? err.message : "加载审批单据失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canView) {
      setItems([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    void loadList(activeTab);
  }, [canView, activeTab, loadList]);

  useDidShow(() => {
    if (!canView) {
      setItems([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    void loadList(activeTab);
  });

  const runAiReview = async (instanceId: number) => {
    setAiReviewLoading(true);
    try {
      const review = await mobileApi.reviewWorkflowAi(instanceId);
      setAiReview(review);
    } catch {
      setAiReview(null);
    } finally {
      setAiReviewLoading(false);
    }
  };

  const openDetail = async (item: MobileWorkflowTask) => {
    setSelectedItem(item);
    setDetail(null);
    setDetailError(null);
    setAiReview(null);
    setComment("");
    setDetailVisible(true);
    const instanceId = item.instanceId ?? item.id;
    if (!instanceId) return;
    setDetailLoading(true);
    void runAiReview(instanceId);
    try {
      const res = await mobileApi.workflowInstanceDetail(instanceId);
      setDetail(res);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "加载审批单详情失败");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAction = async (
    task: MobileWorkflowTask,
    action: "AGREE" | "REJECT",
    customComment?: string
  ) => {
    if (!wf.handle || submitting) return;
    const label = task.instanceTitle || task.title || task.processTitle || `#${task.id}`;
    const ok = await ui.confirm(
      action === "AGREE" ? "确认同意审批" : "确认驳回审批",
      `是否${action === "AGREE" ? "同意" : "驳回"}「${label}」？`
    );
    if (!ok) return;
    setSubmitting(true);
    try {
      const note = (customComment || "").trim() || (action === "AGREE" ? "移动端审批同意" : "移动端审批驳回");
      await mobileApi.handleTask(task.taskId ?? task.id, action, note);
      ui.toast("审批已处理", "success");
      setDetailVisible(false);
      void loadList(activeTab);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "处理失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUrge = async (instanceId: number) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await mobileApi.urgeWorkflowInstance(instanceId);
      ui.toast("已向当前审批人发送催办提醒", "success");
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "催办失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelInstance = async (instanceId: number, title: string) => {
    if (submitting) return;
    const ok = await ui.confirm("确认撤销申请", `确定撤销审批单「${title}」吗？`);
    if (!ok) return;
    setSubmitting(true);
    try {
      await mobileApi.cancelWorkflowInstance(instanceId, "移动端申请人撤销");
      ui.toast("申请已撤销", "success");
      setDetailVisible(false);
      void loadList(activeTab);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "撤销失败");
    } finally {
      setSubmitting(false);
    }
  };

  const detailInst = detail?.instance;
  const detailTitle =
    detailInst?.title ||
    selectedItem?.instanceTitle ||
    selectedItem?.title ||
    selectedItem?.processTitle ||
    "审批单详情";
  const detailStatus = detailInst?.status || selectedItem?.status;
  const detailInstanceId = detailInst?.id ?? selectedItem?.instanceId ?? selectedItem?.id ?? 0;
  const formEntries = useMemo(() => parseFormEntries(detail?.formDataJson), [detail?.formDataJson]);
  const detailLogs = detail?.logs || [];
  const detailTasks = detail?.tasks || [];

  const showPendingFooter = activeTab === "pending" && wf.handle && Boolean(selectedItem);
  const showMineFooter =
    activeTab === "mine" && wf.apply && detailInstanceId > 0 && isRunningStatus(detailStatus);

  return (
    <View className="ds-tab-page">
      <View className="ds-tab-top-zone">
        <View className="ds-list-bar">
          <View className="ds-list-title-wrap">
            <Text className="ds-list-title">待办审批</Text>
            {canView ? (
              <Text className="ds-list-badge is-blue">
                {activeTab === "pending"
                  ? `${items.length} 待办`
                  : activeTab === "completed"
                    ? `${items.length} 已办`
                    : `${items.length} 发起`}
              </Text>
            ) : null}
          </View>
          {wf.apply ? (
            <Button className="ds-list-action-pill is-primary" onClick={() => nav.to("/pages/workflow/apply")}>
              <AppIcon name="plus" size={13} color="#ffffff" />
              <Text>发起审批</Text>
            </Button>
          ) : null}
        </View>

        {allowedTabs.length > 0 ? (
          <View className="ds-underline-tabs">
            {allowedTabs.map((t) => (
              <Button
                key={t.key}
                className={`ds-underline-tab ${activeTab === t.key ? "is-active" : ""}`}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </Button>
            ))}
          </View>
        ) : null}
      </View>

      <View className="m-container" style={{ paddingTop: "0" }}>
        {!canView ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "8px", color: "#8f959e" }}>
            <AppIcon name="lock" size={28} color="#94a3b8" />
            <Text style={{ fontSize: "14px", fontWeight: 500, color: "#646a73" }}>当前账号暂无审批查看权限</Text>
            <Text style={{ fontSize: "12.5px", color: "#8f959e" }}>如需查看或处理审批流程，请联系管理员开通对应权限</Text>
          </View>
        ) : loading ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载审批单据...</Text>
          </View>
        ) : loadError ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadList(activeTab)}>
              <Text>重新加载</Text>
            </View>
          </View>
        ) : items.length === 0 ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>暂无相关流程单据</Text>
          </View>
        ) : (
          items.map((item, idx) => (
            <View
              key={`wf-${item.id}-${item.taskId ?? ""}-${idx}`}
              className="m-card m-col ds-card-clickable"
              style={{ gap: "7px" }}
              onClick={() => void openDetail(item)}
            >
              <View className="m-row" style={{ alignItems: "flex-start" }}>
                <Text
                  style={{
                    fontWeight: 600,
                    fontSize: "15.5px",
                    color: "#1f2329",
                    flex: 1,
                    minWidth: 0,
                    wordBreak: "break-word"
                  }}
                >
                  {item.instanceTitle || item.title || item.processTitle || `审批任务 #${item.id}`}
                </Text>
                <Text className={`m-tag ${workflowStatusTagClass(item.status, activeTab === "pending")}`}>
                  {localizeWorkflowStatus(item.status, activeTab === "pending" ? "待处理" : "已处理")}
                </Text>
              </View>
              <Text
                style={{
                  fontSize: "12.5px",
                  color: "#646a73",
                  whiteSpace: "normal",
                  wordBreak: "break-word"
                }}
              >
                节点：{item.nodeName || "审批中"} · 发起人：
                {formatUserDisplayName(item.initiatorName || item.applicantName, "平台管理员")}
              </Text>
              <View className="m-row" style={{ alignItems: "center" }}>
                <Text
                  style={{
                    fontSize: "12px",
                    color: "#8f959e",
                    fontVariantNumeric: "tabular-nums"
                  }}
                >
                  {item.createdAt ? formatMobileTime(item.createdAt) : "查看详情"}
                </Text>
                <View style={{ display: "inline-flex", alignItems: "center", gap: "2px", color: "#8f959e", fontSize: "12px" }}>
                  <Text>详情</Text>
                  <AppIcon name="chevron-right" size={14} color="#c7c7cc" />
                </View>
              </View>
              {activeTab === "pending" && wf.handle && (
                <View
                  className="m-row"
                  style={{
                    marginTop: "4px",
                    paddingTop: "10px",
                    borderTop: "0.5px solid rgba(60, 60, 67, 0.09)",
                    gap: "10px"
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <View
                    style={{
                      flex: 1,
                      height: "36px",
                      borderRadius: "10px",
                      backgroundColor: "rgba(245, 74, 69, 0.09)",
                      color: "#f54a45",
                      fontSize: "13.5px",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleAction(item, "REJECT");
                    }}
                  >
                    <Text>驳回</Text>
                  </View>
                  <View
                    style={{
                      flex: 1,
                      height: "36px",
                      borderRadius: "10px",
                      backgroundColor: "rgba(51, 112, 255, 0.1)",
                      color: "#3370ff",
                      fontSize: "13.5px",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleAction(item, "AGREE");
                    }}
                  >
                    <Text>同意通过</Text>
                  </View>
                </View>
              )}
            </View>
          ))
        )}
      </View>

      {/* 审批单据详情抽屉 */}
      <MobileSheet
        visible={detailVisible}
        title="审批单详情"
        cancelText="关闭"
        onClose={() => setDetailVisible(false)}
        footer={
          showPendingFooter && selectedItem ? (
            <View className="m-col" style={{ gap: "10px" }}>
              <Textarea
                value={comment}
                onInput={(e) => setComment(e.detail.value)}
                placeholder="输入审批意见或驳回理由（选填）..."
                style={{
                  width: "100%",
                  height: "62px",
                  padding: "8px 12px",
                  borderRadius: "10px",
                  backgroundColor: "#f5f6f7",
                  fontSize: "13.5px",
                  color: "#1f2329"
                }}
              />
              <View className="ds-sheet-action-row">
                <View
                  className="ds-sheet-btn is-danger-soft"
                  onClick={() => void handleAction(selectedItem, "REJECT", comment)}
                >
                  <Text>{submitting ? "处理中..." : "驳回"}</Text>
                </View>
                <View
                  className="ds-sheet-btn is-primary"
                  onClick={() => void handleAction(selectedItem, "AGREE", comment)}
                >
                  <Text>{submitting ? "处理中..." : "同意通过"}</Text>
                </View>
              </View>
            </View>
          ) : showMineFooter ? (
            <View className="ds-sheet-action-row">
              <View
                className="ds-sheet-btn is-danger-soft"
                onClick={() => void handleCancelInstance(detailInstanceId, detailTitle)}
              >
                <Text>撤销申请</Text>
              </View>
              <View
                className="ds-sheet-btn is-primary"
                onClick={() => void handleUrge(detailInstanceId)}
              >
                <Text>催办提醒</Text>
              </View>
            </View>
          ) : undefined
        }
      >
        <View className="ds-detail-summary">
          <View className="m-row" style={{ alignItems: "flex-start", marginBottom: "8px" }}>
            <Text style={{ fontSize: "17px", fontWeight: 700, color: "#1f2329", flex: 1, minWidth: 0, lineHeight: 1.35 }}>
              {detailTitle}
            </Text>
            <Text className={`m-tag ${workflowStatusTagClass(detailStatus, activeTab === "pending")}`}>
              {localizeWorkflowStatus(detailStatus, activeTab === "pending" ? "审批中" : "已处理")}
            </Text>
          </View>
          <Text style={{ fontSize: "12.5px", color: "#646a73", display: "block" }}>
            单号：{detailInst?.instanceNo || selectedItem?.instanceNo || `#${detailInstanceId}`}
            {detailInst?.processName || selectedItem?.processName ? ` · ${detailInst?.processName || selectedItem?.processName}` : ""}
          </Text>
          <Text style={{ fontSize: "12px", color: "#8f959e", marginTop: "4px", display: "block" }}>
            发起人：{formatUserDisplayName(detailInst?.initiatorName || selectedItem?.initiatorName || selectedItem?.applicantName, "平台管理员")}
            {detailInst?.createdAt || selectedItem?.createdAt ? ` · ${formatMobileTime(detailInst?.createdAt || selectedItem?.createdAt)}` : ""}
          </Text>
        </View>

        {detailLoading ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载审批详情与流转记录...</Text>
          </View>
        ) : detailError ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "8px", color: "#646a73" }}>
            <Text>{detailError}</Text>
            {selectedItem ? (
              <View className="ds-soft-pill" onClick={() => void openDetail(selectedItem)}>
                <Text>重新加载</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <>
            <View className="ds-form-section">
              <View className="ds-form-section-head">
                <Text className="ds-form-section-title">申请表单信息</Text>
              </View>
              <View className="ds-form-group">
                <View className="ds-form-row">
                  <Text className="ds-form-label">当前节点</Text>
                  <Text className="ds-detail-val">{detailInst?.currentNodeName || selectedItem?.nodeName || "已结束"}</Text>
                </View>
                {formEntries.length > 0 ? (
                  formEntries.map((entry) => (
                    <View key={entry.label} className="ds-form-row">
                      <Text className="ds-form-label">{entry.label}</Text>
                      <Text className="ds-detail-val">{entry.value}</Text>
                    </View>
                  ))
                ) : (
                  <View className="ds-form-row">
                    <Text className="ds-form-label">附加明细</Text>
                    <Text className="ds-detail-val is-muted">无额外表单字段</Text>
                  </View>
                )}
              </View>
            </View>

            {/* 嵌入式 AI 审单风控卡 */}
            <View className="ds-form-section">
              <View className="ds-form-section-head">
                <Text className="ds-form-section-title">AI 审单风控助手</Text>
                {detailInstanceId ? (
                  <Text
                    style={{ fontSize: "12px", color: "#3370ff", fontWeight: 500 }}
                    onClick={() => void runAiReview(Number(detailInstanceId))}
                  >
                    {aiReviewLoading ? "审单中…" : "重新审单"}
                  </Text>
                ) : null}
              </View>
              <View
                style={{
                  borderRadius: "12px",
                  padding: "11px 12px",
                  backgroundColor:
                    aiReview?.riskLevel === "HIGH"
                      ? "#fff5f5"
                      : aiReview?.riskLevel === "MEDIUM"
                        ? "#fffbeb"
                        : "#f3f7ff",
                  border: "0.5px solid rgba(51, 112, 255, 0.16)"
                }}
              >
                {aiReviewLoading ? (
                  <Text style={{ fontSize: "12.5px", color: "#646a73" }}>AI 正在核验表单要件、红线金额与制度知识库…</Text>
                ) : aiReview ? (
                  <View className="m-col" style={{ gap: "6px" }}>
                    <View className="m-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                      <Text
                        style={{
                          fontSize: "11.5px",
                          fontWeight: 700,
                          color:
                            aiReview.riskLevel === "HIGH"
                              ? "#dc2626"
                              : aiReview.riskLevel === "MEDIUM"
                                ? "#d97706"
                                : "#059669"
                        }}
                      >
                        {aiReview.riskLevel === "HIGH"
                          ? "高风险警惕"
                          : aiReview.riskLevel === "MEDIUM"
                            ? "中风险提醒"
                            : "低风险合规"}
                        {" · "}
                        {aiReview.confidenceScore}分
                      </Text>
                      <Text style={{ fontSize: "11.5px", fontWeight: 600, color: "#3370ff" }}>
                        {aiReview.recommendation === "APPROVE" ? "AI 建议同意" : "建议谨慎复核"}
                      </Text>
                    </View>
                    <Text style={{ fontSize: "12.5px", color: "#1f2329", lineHeight: 1.5, whiteSpace: "normal" }}>
                      {aiReview.summary}
                    </Text>
                    {aiReview.checkItems.slice(0, 4).map((item) => (
                      <Text
                        key={item.code}
                        style={{ fontSize: "11.5px", color: "#4e5969", lineHeight: 1.45, whiteSpace: "normal" }}
                      >
                        {item.status === "PASS" ? "✓" : item.status === "FAIL" ? "✗" : "!"} {item.title}：{item.detail}
                      </Text>
                    ))}
                    {aiReview.suggestedComment && activeTab === "pending" && wf.handle ? (
                      <View
                        style={{
                          marginTop: "4px",
                          padding: "6px 10px",
                          borderRadius: "8px",
                          backgroundColor: "#3370ff",
                          color: "#ffffff",
                          fontSize: "12px",
                          fontWeight: 600,
                          textAlign: "center"
                        }}
                        onClick={() => {
                          setComment(aiReview.suggestedComment);
                          ui.toast("已填入 AI 建议审批意见", "success");
                        }}
                      >
                        <Text>一键填入建议意见</Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <Text style={{ fontSize: "12px", color: "#8f959e" }}>点击右上角「重新审单」获取 AI 风控研判</Text>
                )}
              </View>
            </View>

            <View className="ds-form-section">
              <View className="ds-form-section-head">
                <Text className="ds-form-section-title">审批流转记录</Text>
                <Text className="ds-form-section-hint">
                  {detailLogs.length > 0 ? `${detailLogs.length} 条记录` : `${detailTasks.length} 个节点`}
                </Text>
              </View>
              {detailLogs.length > 0 ? (
                <View className="ds-timeline">
                  {detailLogs.map((log, idx) => (
                    <View key={`log-${log.id}-${idx}`} className="ds-timeline-item">
                      <View className="ds-timeline-dot-col">
                        <View className={`ds-timeline-dot ${logDotTone(log.action)}`} />
                      </View>
                      <View className="ds-timeline-body">
                        <View className="m-row">
                          <Text style={{ fontSize: "14px", fontWeight: 600, color: "#1f2329" }}>
                            {log.nodeName || "审批节点"} ·{" "}
                            {log.actionLabel || ACTION_LABELS[(log.action || "").toUpperCase()] || log.action || "处理"}
                          </Text>
                          <Text style={{ fontSize: "11.5px", color: "#8f959e", fontVariantNumeric: "tabular-nums" }}>
                            {formatMobileTime(log.createdAt)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: "12.5px", color: "#646a73" }}>
                          处理人：{formatUserDisplayName(log.operatorName, "系统")}
                        </Text>
                        {log.comment ? (
                          <View
                            style={{
                              marginTop: "4px",
                              padding: "7px 10px",
                              borderRadius: "8px",
                              backgroundColor: "#f5f6f7",
                              fontSize: "12.5px",
                              color: "#1f2329",
                              lineHeight: 1.45
                            }}
                          >
                            <Text>意见：{log.comment}</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              ) : detailTasks.length > 0 ? (
                <View className="ds-timeline">
                  {detailTasks.map((t, idx) => (
                    <View key={`task-${t.id}-${idx}`} className="ds-timeline-item">
                      <View className="ds-timeline-dot-col">
                        <View className={`ds-timeline-dot ${logDotTone(t.action || t.status)}`} />
                      </View>
                      <View className="ds-timeline-body">
                        <View className="m-row">
                          <Text style={{ fontSize: "14px", fontWeight: 600, color: "#1f2329" }}>
                            {t.nodeName || "审批节点"}
                          </Text>
                          <Text className={`m-tag ${workflowStatusTagClass(t.status, t.status === "PENDING")}`}>
                            {localizeWorkflowStatus(t.status, "待处理")}
                          </Text>
                        </View>
                        <Text style={{ fontSize: "12.5px", color: "#646a73" }}>
                          处理人：{formatUserDisplayName(t.assigneeName, "待分配")}
                        </Text>
                        {t.comment ? (
                          <View
                            style={{
                              marginTop: "4px",
                              padding: "7px 10px",
                              borderRadius: "8px",
                              backgroundColor: "#f5f6f7",
                              fontSize: "12.5px",
                              color: "#1f2329"
                            }}
                          >
                            <Text>意见：{t.comment}</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View className="m-card m-empty" style={{ padding: "20px 12px", color: "#8f959e" }}>
                  <Text>暂无流转日志</Text>
                </View>
              )}
            </View>
          </>
        )}
      </MobileSheet>
    </View>
  );
}
