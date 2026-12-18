import { useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi } from "@/services/real-estate";

export default function ReQueuePage() {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);

  useDidShow(() => {
    void reMobileApi
      .workPage("onsite/registrations")
      .then((res) => setRows(res?.rows || []))
      .catch(() => setRows([]));
  });

  return (
    <View className="m-page">
      <MobileHeader title="案场认筹与开盘排号" subtitle={`${rows.length} 条排号`} showBack />
      <View className="m-container">
        {rows.length === 0 ? (
          <View className="m-card m-empty"><Text>当前暂无开盘排号队列</Text></View>
        ) : (
          rows.map((r, idx) => (
            <View key={String(r.id ?? idx)} className="m-card m-col" style={{ gap: "4px" }}>
              <Text style={{ fontWeight: 600 }}>{String(r.registrationNo || r.title || `排号 #${r.id}`)}</Text>
              <Text className="m-subtitle">{String(r.status || "有效")}</Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
