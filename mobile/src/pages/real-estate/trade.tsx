import { useCallback, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi, type ReMobileOrder } from "@/services/real-estate";
import { ui } from "@/platform/bridge";

export default function ReTradePage() {
  const [orders, setOrders] = useState<ReMobileOrder[]>([]);

  const load = useCallback(async () => {
    const list = await reMobileApi.orders().catch(() => []);
    setOrders(list || []);
  }, []);

  useDidShow(() => {
    void load();
  });

  const handleSign = async (id: number) => {
    await reMobileApi.confirmSign(id);
    ui.toast("已确认转签约", "success");
    void load();
  };

  return (
    <View className="m-page">
      <MobileHeader title="案场认购与签约" subtitle={`${orders.length} 笔成交单`} showBack />
      <View className="m-container">
        {orders.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无案场认购/签约订单</Text></View>
        ) : (
          orders.map((o) => (
            <View key={o.id} className="m-card m-col" style={{ gap: "6px" }}>
              <View className="m-row">
                <Text style={{ fontWeight: 600 }}>{o.orderNo}</Text>
                <Text className={`m-tag ${o.orderStatus === "SIGNED" ? "m-tag-success" : "m-tag-brand"}`}>
                  {o.orderStatus}
                </Text>
              </View>
              <View className="m-row">
                <Text className="m-subtitle">{o.unitLabel || "-"} · {o.paymentMethod || "-"}</Text>
                <Text style={{ fontWeight: 700, color: "#1677ff" }}>
                  ¥{(Number(o.agreedTotalPrice ?? 0) / 10000).toFixed(1)}万
                </Text>
              </View>
              {o.orderStatus === "SUBSCRIBED" && (
                <View className="m-btn m-btn-soft" onClick={() => void handleSign(o.id)}>
                  <Text>确认正式网签</Text>
                </View>
              )}
            </View>
          ))
        )}
      </View>
    </View>
  );
}
