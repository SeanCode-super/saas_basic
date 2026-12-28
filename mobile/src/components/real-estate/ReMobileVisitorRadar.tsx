import { useCallback, useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { apiListReVisitorRadar } from "@/services/real-estate";
import "./batch-a.scss";

const EVENT_LABEL: Record<string, string> = {
  GUEST_FEEDBACK: "主动反馈",
  OPEN_SHARE: "打开选房单",
  VIEW_FLOOR_PLAN: "细看户型图",
  FAVORITE_UNIT: "收藏房源",
  DURATION_PING: "深度停留",
  ASK_AI: "查看房源问答"
};

function displayVisitorName(item: any): string {
  const name = String(item.customerName || item.primaryCustomerName || "").trim();
  if (name) return name;
  const title = String(item.opportunityTitle || "").trim();
  if (title && !/^REOPP[-_]/i.test(title)) return title;
  return title || "意向客户";
}

function collapseVisitorItems(raw: any[]): Array<any & { repeatCount: number }> {
  const grouped = new Map<string, any & { repeatCount: number }>();
  for (const item of raw) {
    const cust = item.opportunityId ?? displayVisitorName(item);
    const rawDetail = String(item.detailText || "")
      .split(/[（(]/)[0]
      .replace(/\s*(?:已停留|停留|关注).*$/, "")
      .trim();
    const proj = item.projectId ?? item.projectName ?? rawDetail;
    const act = item.eventType || "OTHER";
    const key = `${cust}::${proj}::${act}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.repeatCount += 1;
      if (item.createdAt && (!existing.createdAt || String(item.createdAt) > String(existing.createdAt))) {
        existing.createdAt = item.createdAt;
        existing.detailText = item.detailText || existing.detailText;
      }
    } else {
      grouped.set(key, { ...item, repeatCount: 1 });
    }
  }
  return Array.from(grouped.values());
}

export function ReMobileVisitorRadar() {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiListReVisitorRadar(undefined, 20);
      setItems(collapseVisitorItems(Array.isArray(res) ? res : []).slice(0, 6));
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
              {item.repeatCount > 1 ? ` ×${item.repeatCount}` : ""}
            </Text>
            <Text className="mrad-opp">{displayVisitorName(item)}</Text>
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
