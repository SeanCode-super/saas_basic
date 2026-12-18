import { useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { reMobileApi, type ReMobileCommLedger, type ReMobileFinance } from "@/services/real-estate";

export default function ReFinancePage() {
  const [fin, setFin] = useState<ReMobileFinance | null>(null);
  const [comms, setComms] = useState<ReMobileCommLedger[]>([]);

  useDidShow(() => {
    void Promise.all([
      reMobileApi.financeOverview().catch(() => null),
      reMobileApi.commissions().catch(() => [])
    ]).then(([f, c]) => {
      setFin(f);
      setComms(c || []);
    });
  });

  return (
    <View className="m-page">
      <MobileHeader title="资金回款与业绩佣金" showBack />
      <View className="m-container">
        <View className="m-kpi-grid">
          <View className="m-kpi-item">
            <Text className="m-kpi-label">正式签约 GMV</Text>
            <View className="m-kpi-val m-kpi-val-brand">
              <Text>¥{(Number(fin?.signedGmv ?? 0) / 10000).toFixed(1)}万</Text>
            </View>
          </View>
          <View className="m-kpi-item">
            <Text className="m-kpi-label">实收房款</Text>
            <View className="m-kpi-val m-kpi-val-success">
              <Text>¥{(Number(fin?.companyHousingCashReceived ?? 0) / 10000).toFixed(1)}万</Text>
            </View>
          </View>
        </View>
        <View className="m-card m-col" style={{ gap: "8px" }}>
          <Text style={{ fontWeight: 600 }}>佣金计提台账 ({comms.length})</Text>
          {comms.length === 0 ? (
            <View className="m-empty"><Text>暂无佣金计提记录</Text></View>
          ) : (
            comms.map((c) => (
              <View key={c.id} className="m-row" style={{ padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                <View className="m-col" style={{ gap: "2px" }}>
                  <Text style={{ fontWeight: 600 }}>订单 #{c.orderId} · {c.contributionRole}</Text>
                  <Text className="m-subtitle">{c.settlementMonth} · {c.ledgerType}</Text>
                </View>
                <Text style={{ fontWeight: 700, color: "#059669" }}>
                  ¥{Number(c.commissionAmount ?? 0).toLocaleString()}
                </Text>
              </View>
            ))
          )}
        </View>
      </View>
    </View>
  );
}
