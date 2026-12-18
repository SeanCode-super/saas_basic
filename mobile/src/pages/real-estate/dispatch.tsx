import { useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi } from "@/services/real-estate";

export default function ReDispatchPage() {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);

  useDidShow(() => {
    void reMobileApi
      .workPage("customers/dispatch")
      .then((res) => setRows(res?.rows || []))
      .catch(() => setRows([]));
  });

  return (
    <View className="m-page">
      <MobileHeader title="客资分配与派单队列" subtitle={`${rows.length} 条记录`} showBack />
      <View className="m-container">
        {rows.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无待分配客资线索</Text></View>
        ) : (
          rows.map((r, idx) => (
            <View key={String(r.id ?? idx)} className="m-card m-col" style={{ gap: "4px" }}>
              <Text style={{ fontWeight: 600 }}>{String(r.title || r.customerName || `客资 #${r.id}`)}</Text>
              <Text className="m-subtitle">{String(r.status || "待处理")} · {String(r.ownerName || r.source || "-")}</Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
