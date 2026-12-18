import { useCallback, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi, type ReMobilePlan } from "@/services/real-estate";
import { nav, ui } from "@/platform/bridge";

export default function ReWorkbenchPage() {
  const [plans, setPlans] = useState<ReMobilePlan[]>([]);
  const [visitsCount, setVisitsCount] = useState(0);
  const [alerts, setAlerts] = useState<Array<{ title: string; category?: string }>>([]);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  const loadData = useCallback(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [p, v, a] = await Promise.all([
      reMobileApi.workPlans(today).catch(() => []),
      reMobileApi.dailyVisits(today).catch(() => []),
      reMobileApi.alerts().catch(() => [])
    ]);
    setPlans((p || []).filter((x) => x.status !== "DONE" && x.status !== "COMPLETED"));
    setVisitsCount((v || []).length);
    setAlerts((a || []).slice(0, 5));
  }, []);

  useDidShow(() => {
    void loadData();
  });

  const handleComplete = async (id: number) => {
    await reMobileApi.completePlan(id);
    ui.toast("待办已完成", "success");
    void loadData();
  };

  const handleAskAi = async () => {
    if (!aiQuestion.trim() || aiBusy) return;
    setAiBusy(true);
    try {
      const res = await reMobileApi.advisorReply(aiQuestion.trim());
      const text = (res?.replies || []).map((r) => `【${r.styleLabel}】${r.script}`).join("\n\n");
      setAiAnswer(text || "已生成建议回复");
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "AI 回复生成失败");
    } finally {
      setAiBusy(false);
    }
  };

  const tiles = [
    { badge: "客", label: "客户与公海", url: "/pages/real-estate/opportunities" },
    { badge: "盘", label: "在售项目", url: "/pages/real-estate/projects" },
    { badge: "单", label: "案场交易", url: "/pages/real-estate/trade" },
    { badge: "财", label: "资金佣金", url: "/pages/real-estate/finance" },
    { badge: "派", label: "客资派单", url: "/pages/real-estate/dispatch" },
    { badge: "队", label: "团队经营", url: "/pages/real-estate/team" },
    { badge: "开", label: "开盘排号", url: "/pages/real-estate/queue" },
    { badge: "全", label: "全部模块", url: "/pages/real-estate/directory" }
  ];

  return (
    <View className="m-page">
      <MobileHeader title="房产全案销售工作台" subtitle="移动外勤 · 顾问 AI 赋能" showBack />
      <View className="m-container">
        <View className="m-kpi-grid">
          <View className="m-kpi-item">
            <Text className="m-kpi-label">今日待处理计划</Text>
            <View className="m-kpi-val m-kpi-val-brand"><Text>{plans.length}</Text></View>
          </View>
          <View className="m-kpi-item">
            <Text className="m-kpi-label">今日排期带看</Text>
            <View className="m-kpi-val m-kpi-val-success"><Text>{visitsCount}</Text></View>
          </View>
        </View>

        <View className="m-card m-col" style={{ gap: "10px" }}>
          <Text style={{ fontWeight: 600 }}>房产核心业务入口</Text>
          <View className="m-grid-4">
            {tiles.map((t) => (
              <View key={t.url} className="m-action-tile" onClick={() => nav.to(t.url)}>
                <View className="m-action-badge"><Text>{t.badge}</Text></View>
                <Text className="m-action-label">{t.label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View className="m-card m-col" style={{ gap: "8px" }}>
          <Text style={{ fontWeight: 600 }}>AI 谈单回复副驾驶</Text>
          <View className="m-row">
            <Input
              className="m-input"
              value={aiQuestion}
              onInput={(e) => setAiQuestion(e.detail.value)}
              placeholder="输入客户异议，秒出销冠回复..."
            />
            <View className="m-btn m-btn-primary" onClick={() => void handleAskAi()}>
              <Text>{aiBusy ? "生成中" : "生成"}</Text>
            </View>
          </View>
          {aiAnswer ? <Text style={{ fontSize: "13px", whiteSpace: "pre-wrap", color: "#334155" }}>{aiAnswer}</Text> : null}
        </View>

        <View className="m-card m-col" style={{ gap: "8px" }}>
          <Text style={{ fontWeight: 600 }}>今日待办 ({plans.length})</Text>
          {plans.length === 0 ? (
            <View className="m-empty"><Text>今日待办已清零</Text></View>
          ) : (
            plans.map((p) => (
              <View key={p.id} className="m-row" style={{ padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                <View className="m-col" style={{ gap: "2px" }}>
                  <Text style={{ fontWeight: 600 }}>{p.title}</Text>
                  <Text className="m-subtitle">{p.planDate} · {p.priority || "NORMAL"}</Text>
                </View>
                <View className="m-btn m-btn-soft" onClick={() => void handleComplete(p.id)}>
                  <Text>完成</Text>
                </View>
              </View>
            ))
          )}
        </View>

        {alerts.length > 0 && (
          <View className="m-card m-col" style={{ gap: "8px" }}>
            <Text style={{ fontWeight: 600 }}>业务预警提醒</Text>
            {alerts.map((a, idx) => (
              <View key={idx} className="m-row" style={{ padding: "6px 0", borderBottom: "1px solid #f1f5f9" }}>
                <Text>{a.title}</Text>
                <Text className="m-tag m-tag-warn">{a.category || "提醒"}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
