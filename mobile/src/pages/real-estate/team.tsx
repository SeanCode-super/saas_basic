import { useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi } from "@/services/real-estate";

export default function ReTeamPage() {
  const [members, setMembers] = useState<Array<{ id: number; label: string; deptName?: string }>>([]);
  const [report, setReport] = useState<{ deduplicatedOrderCount?: number; deduplicatedSignedGmv?: number } | null>(null);

  useDidShow(() => {
    void Promise.all([
      reMobileApi.teamMembers().catch(() => []),
      reMobileApi.groupReport().catch(() => null)
    ]).then(([m, r]) => {
      setMembers(m || []);
      setReport(r);
    });
  });

  return (
    <View className="m-page">
      <MobileHeader title="团队管理与经营汇总" subtitle={`${members.length} 名成员`} showBack />
      <View className="m-container">
        <View className="m-kpi-grid">
          <View className="m-kpi-item">
            <Text className="m-kpi-label">汇总签约订单</Text>
            <View className="m-kpi-val m-kpi-val-brand"><Text>{report?.deduplicatedOrderCount ?? 0}</Text></View>
          </View>
          <View className="m-kpi-item">
            <Text className="m-kpi-label">汇总签约 GMV</Text>
            <View className="m-kpi-val m-kpi-val-success">
              <Text>¥{(Number(report?.deduplicatedSignedGmv ?? 0) / 10000).toFixed(1)}万</Text>
            </View>
          </View>
        </View>
        {members.map((m) => (
          <View key={m.id} className="m-card m-row">
            <Text style={{ fontWeight: 600 }}>{m.label}</Text>
            <Text className="m-tag m-tag-neutral">{m.deptName || "销售部"}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
