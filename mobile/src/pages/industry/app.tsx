import { useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { request } from "@/services/request";

export default function IndustryAppPage() {
  const router = useRouter();
  const code = router.params.code ? decodeURIComponent(router.params.code) : "";
  const name = router.params.name ? decodeURIComponent(router.params.name) : "行业扩展应用";
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    if (!code) return;
    void request<{ records?: Array<Record<string, unknown>> }>({
      url: `/api/apps/${encodeURIComponent(code)}`,
      params: { pageNo: 1, pageSize: 20 },
      silent: true
    })
      .then((res) => setRecords(res?.records || []))
      .catch(() => setRecords([]));
  }, [code]);

  return (
    <View className="m-page">
      <MobileHeader title={name} subtitle={code || "行业应用"} showBack />
      <View className="m-container">
        {records.length === 0 ? (
          <View className="m-card m-empty"><Text>当前行业应用暂无移动端数据条目</Text></View>
        ) : (
          records.map((r, idx) => (
            <View key={String(r.id ?? idx)} className="m-card m-col" style={{ gap: "4px" }}>
              {Object.entries(r)
                .slice(0, 4)
                .map(([k, v]) => (
                  <View key={k} className="m-row">
                    <Text className="m-subtitle">{k}</Text>
                    <Text>{String(v ?? "-")}</Text>
                  </View>
                ))}
            </View>
          ))
        )}
      </View>
    </View>
  );
}
