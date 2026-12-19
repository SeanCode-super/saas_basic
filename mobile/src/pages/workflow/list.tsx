import { useCallback, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { mobileApi, type MobileWorkflowTask } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatMobileTime, localizeWorkflowStatus, workflowStatusTagClass } from "@/utils/mobileFormat";

type WfTab = "pending" | "completed" | "mine";

export default function WorkflowListPage() {
  const [tab, setTab] = useState<WfTab>("pending");
  const [items, setItems] = useState<MobileWorkflowTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadList = useCallback(async (target: WfTab) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data =
        target === "pending"
          ? await mobileApi.pendingTasks()
          : target === "completed"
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

  useDidShow(() => {
    void loadList(tab);
  });

  const handleTabChange = (next: WfTab) => {
    setTab(next);
    void loadList(next);
  };

  const handleAction = async (task: MobileWorkflowTask, action: "AGREE" | "REJECT") => {
    const label = task.instanceTitle || task.title || task.processTitle || `#${task.id}`;
    const ok = await ui.confirm(
      action === "AGREE" ? "确认同意审批" : "确认驳回审批",
      `是否${action === "AGREE" ? "同意" : "驳回"}「${label}」？`
    );
    if (!ok) return;
    try {
      await mobileApi.handleTask(task.taskId ?? task.id, action, action === "AGREE" ? "移动端审批同意" : "移动端审批驳回");
      ui.toast("审批已处理", "success");
      void loadList(tab);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "处理失败");
    }
  };

  return (
    <View className="ds-tab-page">
      <View className="ds-tab-top-zone">
        <View className="ds-tab-hero">
          <View className="ds-tab-hero-left">
            <Text className="ds-tab-hero-title">审批中心</Text>
            <Text className="ds-tab-hero-sub">
              {tab === "pending" ? `当前 ${items.length} 项待我审批` : tab === "completed" ? `已办理 ${items.length} 项` : `我发起 ${items.length} 项`}
            </Text>
          </View>
          <Button className="ds-tab-hero-btn is-primary" onClick={() => nav.to("/pages/workflow/apply")}>
            <AppIcon name="plus" size={14} color="#ffffff" />
            <Text>发起申请</Text>
          </Button>
        </View>

        <View className="ds-underline-tabs">
          {[
            { key: "pending" as const, label: "待我审批" },
            { key: "completed" as const, label: "我已办理" },
            { key: "mine" as const, label: "我发起的" }
          ].map((t) => (
            <Button
              key={t.key}
              className={`ds-underline-tab ${tab === t.key ? "is-active" : ""}`}
              onClick={() => handleTabChange(t.key)}
            >
              {t.label}
            </Button>
          ))}
        </View>
      </View>

      <View className="m-container" style={{ paddingTop: "0" }}>

        {loading ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载审批单据...</Text>
          </View>
        ) : loadError ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadList(tab)}>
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
                <Text className={`m-tag ${workflowStatusTagClass(item.status, tab === "pending")}`}>
                  {localizeWorkflowStatus(item.status, tab === "pending" ? "待处理" : "已处理")}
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
              {tab === "pending" && (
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
