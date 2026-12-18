import { useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileInventory } from "@/services/api";

export default function ErpInventoryPage() {
  const [rows, setRows] = useState<MobileInventory[]>([]);
  const [onlyLow, setOnlyLow] = useState(false);
  const [kw, setKw] = useState("");

  useDidShow(() => {
    void mobileApi.inventory().then((list) => setRows(list || [])).catch(() => setRows([]));
  });

  const filtered = useMemo(() => {
    const q = kw.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyLow && !r.isLowStock) return false;
      if (!q) return true;
      return (
        (r.productName || "").toLowerCase().includes(q) ||
        (r.productCode || "").toLowerCase().includes(q) ||
        (r.warehouseName || "").toLowerCase().includes(q)
      );
    });
  }, [rows, onlyLow, kw]);

  return (
    <View className="m-page">
      <MobileHeader title="ERP 实时库存" subtitle={`共 ${filtered.length} 项库存`} showBack />
      <View className="m-container">
        <View className="m-seg">
          <View className={`m-seg-item ${!onlyLow ? "m-seg-active" : ""}`} onClick={() => setOnlyLow(false)}>
            <Text>全部库存 ({rows.length})</Text>
          </View>
          <View className={`m-seg-item ${onlyLow ? "m-seg-active" : ""}`} onClick={() => setOnlyLow(true)}>
            <Text>低库存预警 ({rows.filter((r) => r.isLowStock).length})</Text>
          </View>
        </View>
        <Input className="m-input" value={kw} onInput={(e) => setKw(e.detail.value)} placeholder="搜索商品名称、SKU 或仓库..." />
        {filtered.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无符合条件的库存记录</Text></View>
        ) : (
          filtered.map((item) => (
            <View key={item.id} className="m-card m-col" style={{ gap: "6px" }}>
              <View className="m-row">
                <Text style={{ fontWeight: 600 }}>{item.productName}</Text>
                <Text className={`m-tag ${item.isLowStock ? "m-tag-danger" : "m-tag-success"}`}>
                  {item.isLowStock ? "低库存" : "充足"}
                </Text>
              </View>
              <View className="m-row">
                <Text className="m-subtitle">{item.warehouseName || "默认仓"} · {item.productCode || "-"}</Text>
                <Text style={{ fontWeight: 700, color: "#1677ff" }}>
                  可用 {item.availableQuantity} / {item.stockQuantity} {item.unit || ""}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
