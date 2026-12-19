import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { mobileApi, type MobileWorkflowTask } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatMobileTime, localizeWorkflowStatus, workflowStatusTagClass } from "@/utils/mobileFormat";
import { getCurrentMobileUser, useMobileUser } from "@/utils/permissions";
import { workflowAccess } from "@/utils/workflow-access";

type WfTab = "pending" | "completed" | "mine";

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

  const handleTabChange = (next: WfTab) => {
    setTab(next);
  };

  const handleAction = async (task: MobileWorkflowTask, action: "AGREE" | "REJECT") => {
    if (!wf.handle) return;
    const label = task.instanceTitle || task.title || task.processTitle || `#${task.id}`;
    const ok = await ui.confirm(
      action === "AGREE" ? "确认同意审批" : "确认驳回审批",
      `是否${action === "AGREE" ? "同意" : "驳回"}「${label}」？`
    );
    if (!ok) return;
    try {
      await mobileApi.handleTask(task.taskId ?? task.id, action, action === "AGREE" ? "移动端审批同意" : "移动端审批驳回");
      ui.toast("审批已处理", "success");
      void loadList(activeTab);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "处理失败");
    }
  };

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
                onClick={() => handleTabChange(t.key)}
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
          items.map((item) => (
            <View key={item.id} className="m-card m-col" style={{ gap: "7px" }}>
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
                节点：{item.nodeName || "审批中"} · 发起人：{item.initiatorName || item.applicantName || "-"}
              </Text>
              {item.createdAt ? (
                <Text
                  style={{
                    fontSize: "12px",
                    color: "#8f959e",
                    fontVariantNumeric: "tabular-nums"
                  }}
                >
                  {formatMobileTime(item.createdAt)}
                </Text>
              ) : null}
              {activeTab === "pending" && wf.handle && (
                <View
                  className="m-row"
                  style={{
                    marginTop: "4px",
                    paddingTop: "10px",
                    borderTop: "0.5px solid rgba(60, 60, 67, 0.09)",
                    gap: "10px"
                  }}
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
                    onClick={() => void handleAction(item, "REJECT")}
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
                    onClick={() => void handleAction(item, "AGREE")}
                  >
                    <Text>同意通过</Text>
                  </View>
                </View>
              )}
            </View>
          ))
        )}
      </View>
    </View>
  );
}
