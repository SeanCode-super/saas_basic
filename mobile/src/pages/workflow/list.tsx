import { useCallback, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileWorkflowTask } from "@/services/api";
import { nav, ui } from "@/platform/bridge";

type WfTab = "pending" | "completed" | "mine";

export default function WorkflowListPage() {
  const [tab, setTab] = useState<WfTab>("pending");
  const [items, setItems] = useState<MobileWorkflowTask[]>([]);
  const [loading, setLoading] = useState(false);

  const loadList = useCallback(async (target: WfTab) => {
    setLoading(true);
    try {
      const data =
        target === "pending"
          ? await mobileApi.pendingTasks()
          : target === "completed"
            ? await mobileApi.completedTasks()
            : await mobileApi.myInstances();
      setItems(data || []);
    } catch {
      setItems([]);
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
    const ok = await ui.confirm(
      action === "AGREE" ? "确认同意审批" : "确认驳回审批",
      `是否${action === "AGREE" ? "同意" : "驳回"}「${task.title || task.processTitle || task.id}」？`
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
    <View className="m-page">
      <MobileHeader
        title="审批中心"
        right={
          <View className="m-btn m-btn-primary" onClick={() => nav.to("/pages/workflow/apply")}>
            <Text>发起申请</Text>
          </View>
        }
      />

      <View className="m-container">
        <View className="m-seg">
          {[
            { key: "pending" as const, label: "待我审批" },
            { key: "completed" as const, label: "我已办理" },
            { key: "mine" as const, label: "我发起的" }
          ].map((t) => (
            <View
              key={t.key}
              className={`m-seg-item ${tab === t.key ? "m-seg-active" : ""}`}
              onClick={() => handleTabChange(t.key)}
            >
              <Text>{t.label}</Text>
            </View>
          ))}
        </View>

        {loading ? (
          <View className="m-empty"><Text>正在加载审批单据...</Text></View>
        ) : items.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无相关流程单据</Text></View>
        ) : (
          items.map((item) => (
            <View key={item.id} className="m-card m-col" style={{ gap: "8px" }}>
              <View className="m-row">
                <Text style={{ fontWeight: 600, fontSize: "15px" }}>
                  {item.title || item.processTitle || `审批任务 #${item.id}`}
                </Text>
                <Text className={`m-tag ${tab === "pending" ? "m-tag-warn" : "m-tag-success"}`}>
                  {item.status || (tab === "pending" ? "待处理" : "已处理")}
                </Text>
              </View>
              <Text className="m-subtitle">
                节点：{item.nodeName || "审批中"} · 发起人：{item.applicantName || "-"}
              </Text>
              {tab === "pending" && (
                <View className="m-row" style={{ marginTop: "4px" }}>
                  <View className="m-btn m-btn-danger" style={{ flex: 1 }} onClick={() => void handleAction(item, "REJECT")}>
                    <Text>驳回</Text>
                  </View>
                  <View className="m-btn m-btn-primary" style={{ flex: 1 }} onClick={() => void handleAction(item, "AGREE")}>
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
