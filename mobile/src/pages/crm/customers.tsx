import { useCallback, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileCustomer } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatIndustry, formatOwnerName } from "@/utils/dict";

export default function CrmCustomersPage() {
  const [isPool, setIsPool] = useState<number>(0);
  const [keyword, setKeyword] = useState("");
  const [list, setList] = useState<MobileCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async (pool: number, kw: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await mobileApi.customers(pool, kw.trim() || undefined);
      setList(rows || []);
    } catch (err) {
      setList([]);
      setLoadError(err instanceof Error ? err.message : "加载客户列表失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => {
    void loadData(isPool, keyword);
  });

  const handleClaim = async (c: MobileCustomer) => {
    try {
      await mobileApi.claimCustomer(c.id);
      ui.toast(`已认领「${c.name}」`, "success");
      void loadData(isPool, keyword);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "认领失败");
    }
  };

  return (
    <View className="m-page">
      <MobileHeader title="客户外勤管理" subtitle={`共 ${list.length} 位客户`} />
      <View className="m-container">
        <View className="m-seg">
          <View
            className={`m-seg-item ${isPool === 0 ? "m-seg-active" : ""}`}
            onClick={() => {
              setIsPool(0);
              void loadData(0, keyword);
            }}
          >
            <Text>我的私海客户</Text>
          </View>
          <View
            className={`m-seg-item ${isPool === 1 ? "m-seg-active" : ""}`}
            onClick={() => {
              setIsPool(1);
              void loadData(1, keyword);
            }}
          >
            <Text>公海待认领</Text>
          </View>
        </View>

        <View className="m-row">
          <Input
            className="m-input"
            value={keyword}
            onInput={(e) => setKeyword(e.detail.value)}
            onConfirm={() => void loadData(isPool, keyword)}
            placeholder="搜索客户名称、行业或电话..."
          />
          <View className="m-btn m-btn-primary" onClick={() => void loadData(isPool, keyword)}>
            <Text>搜索</Text>
          </View>
        </View>

        {loading ? (
          <View className="m-empty"><Text>正在加载客户列表...</Text></View>
        ) : loadError ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>{loadError}</Text>
            <View className="m-btn m-btn-soft" onClick={() => void loadData(isPool, keyword)}>
              <Text>重新加载</Text>
            </View>
          </View>
        ) : list.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无匹配客户档案</Text></View>
        ) : (
          list.map((c) => (
            <View key={c.id} className="m-card m-col" style={{ gap: "8px" }}>
              <View className="m-row" style={{ alignItems: "flex-start" }}>
                <Text style={{ fontWeight: 600, fontSize: "15px", flex: 1, minWidth: 0, wordBreak: "break-word" }}>
                  {c.name}
                </Text>
                <Text className={`m-tag ${c.level === "A" ? "m-tag-danger" : "m-tag-brand"}`}>
                  {c.level || "B"}级
                </Text>
              </View>
              <Text className="m-subtitle" style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
                {c.industry ? formatIndustry(c.industry) : "通用行业"} · {c.mobile || "未留电话"} · {formatOwnerName(c.ownerUserName, isPool === 1)}
              </Text>
              <View className="m-row" style={{ marginTop: "4px" }}>
                {c.mobile && (
                  <View className="m-btn m-btn-outline" onClick={() => ui.callPhone(c.mobile!)}>
                    <Text>拨打电话</Text>
                  </View>
                )}
                {isPool === 1 ? (
                  <View className="m-btn m-btn-primary" onClick={() => void handleClaim(c)}>
                    <Text>立即认领</Text>
                  </View>
                ) : (
                  <View
                    className="m-btn m-btn-soft"
                    onClick={() => nav.to(`/pages/crm/follow-up?id=${c.id}&name=${encodeURIComponent(c.name)}`)}
                  >
                    <Text>写跟进记录</Text>
                  </View>
                )}
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
