import { useCallback, useEffect, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { mobileWorkUrl } from "@/utils/re-navigation";
import { reGet } from "@/utils/re-queues";
import { ReMobileAdvisorAiModal, type MobileAdvisorAiTab } from "./ReMobileAdvisorAiModal";
import "./batch-a.scss";

export function ReMobileDailyActionsCard() {
  const [queue, setQueue] = useState<any>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalTab, setModalTab] = useState<MobileAdvisorAiTab>("battle");
  const [modalOppId, setModalOppId] = useState<number | undefined>(undefined);
  const [modalCustName, setModalCustName] = useState<string | undefined>(undefined);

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
    if (!txt) return;
    void Taro.setClipboardData({
      data: txt,
      success: () => void Taro.showToast({ title: "微信话术已复制", icon: "success" })
    });
  };

  return (
    <View className="mdaily">
      <View className="md-head">
        <View>
          <Text className="md-title">今日 AI 赚钱行动流 · {queue?.dateLabel || "今日"}</Text>
          <Text className="md-sub">{queue?.headlineSummary || "按成交胜率与紧迫度排序"}</Text>
        </View>
        <View className="md-top-ops">
          <Button size="mini" className="mb-pri" onClick={() => openTool("reply")}>
            秒回外挂
          </Button>
          <Button size="mini" className="mb-soft" onClick={() => openTool("roleplay")}>
            对练
          </Button>
        </View>
      </View>

      {queue?.items?.length > 0 && (
        <View className="md-list">
          {queue.items.slice(0, 4).map((item: any) => (
            <View key={item.opportunityId} className="md-item">
              <View className="md-row">
                <Text className="md-rank">{item.rank}</Text>
                <Text
                  className="md-name"
                  onClick={() => void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", item.opportunityId) })}
                >
                  {item.customerName} ›
                </Text>
                <Text
                  className={`md-tag ${
                    item.urgencyCode === "HOT_CLOSE" ? "ok" : item.urgencyCode === "POOL_WARNING" ? "bad" : "warn"
                  }`}
                >
                  {item.urgencyLabel}
                </Text>
                <Text className="md-win">{item.winProbabilityPct}%</Text>
              </View>
              <Text className="md-goal">{item.actionGoal}</Text>
              <View className="md-ops">
                <Button size="mini" className="mb-pri" onClick={() => openTool("battle", item)}>
                  30秒战前卡
                </Button>
                <Button size="mini" className="mb-soft" onClick={() => openTool("reply", item)}>
                  秒回
                </Button>
                <Button size="mini" className="mb-soft" onClick={() => openTool("crm", item)}>
                  回写CRM
                </Button>
                <Button size="mini" className="mb-soft" onClick={() => openTool("proposal", item)}>
                  方案卡
                </Button>
                <Button size="mini" className="mb-soft" onClick={() => copyWechat(item.readyWechatScript)}>
                  复制微信
                </Button>
              </View>
            </View>
          ))}
        </View>
      )}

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
