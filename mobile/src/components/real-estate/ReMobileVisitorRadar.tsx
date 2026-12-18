import { useCallback, useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { apiListReVisitorRadar } from "@/services/real-estate";
import "./batch-a.scss";

const EVENT_LABEL: Record<string, string> = {
  OPEN_SHARE: "打开选房单",
  VIEW_FLOOR_PLAN: "细看户型图",
  FAVORITE_UNIT: "收藏房源",
  DURATION_PING: "深度浏览",
  ASK_AI: "咨询 AI"
};

export function ReMobileVisitorRadar() {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiListReVisitorRadar(undefined, 4);
      setItems(Array.isArray(res) ? res : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!items.length) return null;

  return (
    <View className="mrad-card">
      <View className="mrad-head">
        <View className="mrad-title-wrap">
          <View className="mrad-dot" />
          <Text className="mrad-title">客户访客雷达（{items.length}）</Text>
        </View>
        <Text className="mrad-refresh" onClick={() => void load()}>
          {loading ? "刷新中" : "刷新"}
        </Text>
      </View>

      {items.map((item) => (
        <View
          key={item.id}
          className="mrad-row"
          onClick={() => void Taro.navigateTo({ url: `/pages/real-estate/opportunities?recordId=${item.opportunityId}` })}
        >
          <View className="mrad-row-top">
            <Text className={`mrad-badge${item.eventType === "FAVORITE_UNIT" ? " hot" : ""}`}>
              {EVENT_LABEL[item.eventType] || "访客动态"}
            </Text>
            <Text className="mrad-opp">{item.opportunityTitle}</Text>
            <Text className="mrad-time">
              {item.createdAt ? String(item.createdAt).replace("T", " ").slice(5, 16) : ""}
            </Text>
          </View>
          <Text className="mrad-detail">{item.detailText}</Text>
        </View>
      ))}
    </View>
  );
}

export default ReMobileVisitorRadar;
