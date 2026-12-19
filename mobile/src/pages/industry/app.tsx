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
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>缺少行业应用编码参数（code），请返回上一页重新进入</Text>
            <View className="ds-soft-pill" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : loading && records.length === 0 ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载应用数据...</Text>
          </View>
        ) : loadError && records.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadRecords()}>
              <Text>重新加载</Text>
            </View>
          </View>
        ) : (
          <>
            {loadError && (
              <View className="m-card m-row">
                <Text style={{ fontSize: "12.5px", color: "#f54a45", flex: 1, minWidth: 0 }}>
                  {loadError}
                </Text>
                <View className="ds-soft-pill" onClick={() => void loadRecords()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {records.length === 0 ? (
              <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                <Text>当前行业应用暂无移动端数据条目</Text>
              </View>
            ) : (
              records.map((r, idx) => {
                const entries = Object.entries(r).slice(0, 4);
                return (
                  <View key={String(r.id ?? idx)} className="m-card" style={{ padding: "4px 16px" }}>
                    {entries.map(([k, v], entryIdx) => (
                      <View
                        key={k}
                        className="m-row"
                        style={{
                          alignItems: "flex-start",
                          gap: "12px",
                          padding: "10px 0",
                          borderBottom:
                            entryIdx === entries.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
                        }}
                      >
                        <Text style={{ fontSize: "13px", color: "#8f959e", flexShrink: 0, maxWidth: "40%" }}>
                          {k}
                        </Text>
                        <Text
                          style={{
                            fontSize: "14px",
                            fontWeight: 500,
                            color: "#1f2329",
                            flex: 1,
                            minWidth: 0,
                            textAlign: "right",
                            wordBreak: "break-word"
                          }}
                        >
                          {v == null || v === "" ? "-" : String(v)}
                        </Text>
                      </View>
                    ))}
                  </View>
                );
              })
            )}
          </>
        )}
      </View>
    </View>
  );
}
