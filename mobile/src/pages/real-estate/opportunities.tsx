import { useCallback, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi, type ReMobileOpp, type ReMobilePoolCard } from "@/services/real-estate";
import { ui } from "@/platform/bridge";

export default function ReOpportunitiesPage() {
  const [tab, setTab] = useState<"mine" | "pool">("mine");
  const [opps, setOpps] = useState<ReMobileOpp[]>([]);
  const [pool, setPool] = useState<ReMobilePoolCard[]>([]);

  const loadAll = useCallback(async () => {
    const [o, p] = await Promise.all([
      reMobileApi.opportunities().catch(() => []),
      reMobileApi.pool().catch(() => [])
    ]);
    setOpps(o || []);
    setPool((p || []).filter((c) => c.claimableByMe !== false));
  }, []);

  useDidShow(() => {
    void loadAll();
  });

  const handleClaim = async (id: number) => {
    try {
      await reMobileApi.claimPool(id);
      ui.toast("公海客户已认领至我的私海", "success");
      void loadAll();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "认领失败");
      void loadAll();
    }
  };

  return (
    <View className="m-page">
      <MobileHeader title="客户档案与公海抢客" showBack />
      <View className="m-container">
        <View className="m-seg">
          <View className={`m-seg-item ${tab === "mine" ? "m-seg-active" : ""}`} onClick={() => setTab("mine")}>
            <Text>我的客户 ({opps.length})</Text>
          </View>
          <View className={`m-seg-item ${tab === "pool" ? "m-seg-active" : ""}`} onClick={() => setTab("pool")}>
            <Text>公海抢客 ({pool.length})</Text>
          </View>
        </View>

        {tab === "mine" ? (
          opps.length === 0 ? (
            <View className="m-card m-empty"><Text>暂无私海客户档案</Text></View>
          ) : (
            opps.map((o) => (
              <View key={o.id} className="m-card m-col" style={{ gap: "6px" }}>
                <View className="m-row">
                  <Text style={{ fontWeight: 600 }}>{o.primaryCustomerName || o.title}</Text>
                  <Text className="m-tag m-tag-brand">{o.stage || "跟进中"}</Text>
                </View>
                <Text className="m-subtitle">
                  {o.opportunityCode} · {o.primaryCustomerPhoneMasked || "未留电"} · {o.ownerUserName || "-"}
                </Text>
              </View>
            ))
          )
        ) : pool.length === 0 ? (
          <View className="m-card m-empty"><Text>当前公海暂无可认领客户</Text></View>
        ) : (
          pool.map((c) => (
            <View key={c.opportunityId} className="m-card m-row">
              <View className="m-col" style={{ gap: "3px" }}>
                <Text style={{ fontWeight: 600 }}>{c.title || c.opportunityCode}</Text>
                <Text className="m-subtitle">
                  {c.poolName || "共享公海"} · 预算 {c.budgetBand || "-"}
                </Text>
              </View>
              <View className="m-btn m-btn-primary" onClick={() => void handleClaim(c.opportunityId)}>
                <Text>抢客认领</Text>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
