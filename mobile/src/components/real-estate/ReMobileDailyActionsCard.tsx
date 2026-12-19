import { useCallback, useEffect, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileActionSheet } from "@/components/ui/MobileActionSheet";
import { mobileWorkUrl } from "@/utils/re-navigation";
import { reGet } from "@/utils/re-queues";
import { ReMobileAdvisorAiModal, type MobileAdvisorAiTab } from "./ReMobileAdvisorAiModal";
import "./batch-a.scss";

function cleanUrgencyLabel(code?: string, raw?: string): string {
  if (code === "HOT_CLOSE") return "高意向";
  if (code === "POOL_WARNING") return "即将掉海";
  const text = String(raw || "").trim();
  if (!text || text.includes("最容易签")) return "重点跟进";
  if (text.includes("抢救") || text.includes("首呼")) return "待首联";
  return text;
}

function cleanActionGoal(raw?: string): string {
  const s = String(raw || "")
    .replace(/^Step\s*\d+\s*[\[【][^\]】]+[\]】]\s*/i, "")
    .replace(/[，,、]\s*标题\s*$/, "")
    .trim();
  return s || "建议今日跟进客户意向与看房安排";
}

export function ReMobileDailyActionsCard() {
  const [queue, setQueue] = useState<any>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalTab, setModalTab] = useState<MobileAdvisorAiTab>("battle");
  const [modalOppId, setModalOppId] = useState<number | undefined>(undefined);
  const [modalCustName, setModalCustName] = useState<string | undefined>(undefined);
  const [moreItem, setMoreItem] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const res = await reGet<any>("ai/advisor/daily-actions");
      setQueue(res);
    } catch {
      // silent fallback
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openTool = (tab: MobileAdvisorAiTab, item?: any) => {
    setModalTab(tab);
    setModalOppId(item?.opportunityId);
    setModalCustName(item?.customerName);
    setModalVisible(true);
  };

  const copyWechat = (txt: string) => {
    if (!txt) {
      void Taro.showToast({ title: "暂无可复制话术", icon: "none" });
      return;
    }
    void Taro.setClipboardData({
      data: txt,
      success: () => void Taro.showToast({ title: "微信话术已复制", icon: "success" })
    });
  };

  const items: any[] = Array.isArray(queue?.items) ? queue.items : [];

  return (
    <View className="mdaily">
      <View className="md-head">
        <View className="ds-section-title-wrap">
          <Text className="ds-section-title">今日优先跟进</Text>
          {items.length > 0 ? <Text className="ds-count-pill">{items.length}</Text> : null}
        </View>
        <View className="md-top-ops">
          <Button className="ds-link-btn" onClick={() => openTool("reply")}>
            话术助手
          </Button>
          <Button className="ds-link-btn" style={{ color: "#475569" }} onClick={() => openTool("roleplay")}>
            演练
          </Button>
        </View>
      </View>

      {items.length > 0 ? (
        <View className="md-list">
          {items.slice(0, 4).map((item: any) => (
            <View key={item.opportunityId} className="md-item">
              <View className="md-row">
                <Text className={`md-rank${item.rank === 1 ? " is-top" : ""}`}>{item.rank}</Text>
                <Text
                  className="md-name"
                  onClick={() => void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", item.opportunityId) })}
                >
                  {item.customerName}
                </Text>
                <Text
                  className={`md-tag ${
                    item.urgencyCode === "HOT_CLOSE" ? "ok" : item.urgencyCode === "POOL_WARNING" ? "bad" : "warn"
                  }`}
                >
                  {cleanUrgencyLabel(item.urgencyCode, item.urgencyLabel)}
                </Text>
                <View className="ds-prob-wrap">
                  <Text className={`ds-prob-val${Number(item.winProbabilityPct || 0) >= 70 ? " is-high" : ""}`}>
                    {item.winProbabilityPct}%
                  </Text>
                  <View className="ds-prob-track">
                    <View
                      className={`ds-prob-fill${Number(item.winProbabilityPct || 0) >= 70 ? " is-high" : ""}`}
                      style={{ width: `${Math.min(100, Math.max(8, Number(item.winProbabilityPct || 0)))}%` }}
                    />
                  </View>
                </View>
              </View>

              <Text className="md-goal">{cleanActionGoal(item.actionGoal)}</Text>

              <View className="md-ops">
                <Button className="ds-soft-pill" onClick={() => openTool("battle", item)}>
                  战前简报
                </Button>
                <Button className="ds-ghost-pill" onClick={() => openTool("reply", item)}>
                  快捷回复
                </Button>
                <Button
                  className="ds-icon-more"
                  aria-label="更多操作"
                  onClick={() => setMoreItem(item)}
                >
                  <AppIcon name="more" size={16} color="#475569" />
                </Button>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text className="md-empty">今日暂无待推进的重点客户</Text>
      )}

      <MobileActionSheet
        visible={Boolean(moreItem)}
        title={moreItem ? `${moreItem.customerName} · 更多操作` : undefined}
        onClose={() => setMoreItem(null)}
        items={
          moreItem
            ? [
                { key: "crm", label: "回写 CRM 跟进记录", onClick: () => openTool("crm", moreItem) },
                { key: "proposal", label: "生成购房方案卡", onClick: () => openTool("proposal", moreItem) },
                { key: "copy", label: "复制微信跟进话术", onClick: () => copyWechat(moreItem.readyWechatScript) },
                {
                  key: "detail",
                  label: "查看客户档案详情",
                  onClick: () => void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", moreItem.opportunityId) })
                }
              ]
            : []
        }
      />

      <ReMobileAdvisorAiModal
        visible={modalVisible}
        initialTab={modalTab}
        opportunityId={modalOppId}
        customerName={modalCustName}
        onClose={() => setModalVisible(false)}
        onSynced={() => void load()}
      />
    </View>
  );
}

export default ReMobileDailyActionsCard;
