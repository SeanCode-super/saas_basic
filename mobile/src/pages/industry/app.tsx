import { useCallback, useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { request } from "@/services/request";
import { nav } from "@/platform/bridge";
import { safeDecodeURIComponent } from "@/utils/mobileFormat";

export default function IndustryAppPage() {
  const router = useRouter();
  const code = safeDecodeURIComponent(router.params.code).trim();
  const name = safeDecodeURIComponent(router.params.name, "行业扩展应用");
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(Boolean(code));
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    if (!code) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const res = await request<{ records?: Array<Record<string, unknown>> }>({
        url: `/api/apps/${encodeURIComponent(code)}`,
        params: { pageNo: 1, pageSize: 20 },
        silent: true
      });
      setRecords(res?.records || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载行业应用数据失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  return (
    <View className="m-page m-page--inner">
      <MobileHeader title={name} subtitle={code || "参数无效"} showBack />
      <View className="m-container">
        {!code ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>缺少行业应用编码参数（code），请返回上一页重新进入</Text>
            <View className="m-btn m-btn-soft" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : loading && records.length === 0 ? (
          <View className="m-card m-empty">
            <Text>正在加载应用数据...</Text>
          </View>
        ) : loadError && records.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>{loadError}</Text>
            <View className="m-btn m-btn-soft" onClick={() => void loadRecords()}>
              <Text>重新加载</Text>
            </View>
          </View>
        ) : (
          <>
            {loadError && (
              <View className="m-card m-row">
                <Text className="m-subtitle" style={{ color: "#dc2626", flex: 1, minWidth: 0 }}>
                  {loadError}
                </Text>
                <View className="m-btn m-btn-soft" onClick={() => void loadRecords()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {records.length === 0 ? (
              <View className="m-card m-empty"><Text>当前行业应用暂无移动端数据条目</Text></View>
            ) : (
              records.map((r, idx) => (
                <View key={String(r.id ?? idx)} className="m-card m-col" style={{ gap: "4px" }}>
                  {Object.entries(r)
                    .slice(0, 4)
                    .map(([k, v]) => (
                      <View key={k} className="m-row" style={{ alignItems: "flex-start", gap: "12px" }}>
                        <Text className="m-subtitle" style={{ flexShrink: 0, maxWidth: "40%" }}>{k}</Text>
                        <Text style={{ flex: 1, minWidth: 0, textAlign: "right", wordBreak: "break-word" }}>
                          {v == null || v === "" ? "-" : String(v)}
                        </Text>
                      </View>
                    ))}
                </View>
              ))
            )}
          </>
        )}
      </View>
    </View>
  );
}
