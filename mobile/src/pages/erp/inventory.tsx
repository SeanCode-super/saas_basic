import { useCallback, useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileInventory } from "@/services/api";

interface StockMovementRow {
  id: number;
  productName?: string;
  warehouseName?: string;
  recordType?: string;
  quantity?: number;
  remark?: string;
  createdAt?: string;
}

export default function ErpInventoryPage() {
  const [rows, setRows] = useState<MobileInventory[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [tab, setTab] = useState<"all" | "low" | "movements">("all");
  const [kw, setKw] = useState("");

  const loadData = useCallback(async () => {
    const [inv, recs] = await Promise.all([
      mobileApi.inventory().catch(() => []),
      mobileApi.inventoryRecords().catch(() => [])
    ]);
    setRows(inv || []);
    setMovements(recs || []);
  }, []);

  useDidShow(() => {
    void loadData();
  });

  const filtered = useMemo(() => {
    const q = kw.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab === "low" && !r.isLowStock) return false;
      if (!q) return true;
      return (
        (r.productName || "").toLowerCase().includes(q) ||
        (r.productCode || "").toLowerCase().includes(q) ||
        (r.warehouseName || "").toLowerCase().includes(q)
      );
    });
  }, [rows, tab, kw]);

  return (
    <View className="m-page">
      <MobileHeader title="ERP 实时库存" subtitle={`共 ${rows.length} 项库存 · ${movements.length} 条流水`} showBack />
      <View className="m-container">
        <View className="m-seg">
          <View className={`m-seg-item ${tab === "all" ? "m-seg-active" : ""}`} onClick={() => setTab("all")}>
            <Text>全部 ({rows.length})</Text>
          </View>
          <View className={`m-seg-item ${tab === "low" ? "m-seg-active" : ""}`} onClick={() => setTab("low")}>
            <Text>预警 ({rows.filter((r) => r.isLowStock).length})</Text>
          </View>
          <View className={`m-seg-item ${tab === "movements" ? "m-seg-active" : ""}`} onClick={() => setTab("movements")}>
            <Text>出入库流水 ({movements.length})</Text>
          </View>
        </View>

        {tab !== "movements" ? (
          <>
            <Input
              className="m-input"
              value={kw}
              onInput={(e) => setKw(e.detail.value)}
              placeholder="搜索商品名称、SKU 或仓库..."
            />
            {filtered.length === 0 ? (
              <View className="m-card m-empty">
                <Text>暂无符合条件的库存记录</Text>
              </View>
            ) : (
              filtered.map((item) => (
                <View key={item.id} className="m-card m-col" style={{ gap: "6px" }}>
                  <View className="m-row">
                    <Text style={{ fontWeight: 600 }}>{item.productName}</Text>
                    <Text className={`m-tag ${item.isLowStock ? "m-tag-danger" : "m-tag-success"}`}>
                      {item.isLowStock ? "低库存预警" : "库存充足"}
                    </Text>
                  </View>
                  <View className="m-row">
                    <Text className="m-subtitle">
                      {item.warehouseName || "默认仓"} · {item.productCode || "-"}
                    </Text>
                    <Text style={{ fontWeight: 700, color: "#1677ff" }}>
                      可用 {item.availableQuantity} / {item.stockQuantity} {item.unit || ""}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </>
        ) : movements.length === 0 ? (
          <View className="m-card m-empty">
            <Text>暂无库存变动流水</Text>
          </View>
        ) : (
          movements.slice(0, 40).map((m) => (
            <View key={m.id} className="m-card m-col" style={{ gap: "4px" }}>
              <View className="m-row">
                <Text style={{ fontWeight: 600 }}>{m.productName || "库存调整"}</Text>
                <Text className={`m-tag ${m.recordType === "IN" ? "m-tag-success" : "m-tag-brand"}`}>
                  {m.recordType === "IN" ? "入库" : "出库"} {m.quantity ?? 0}
                </Text>
              </View>
              <Text className="m-subtitle">
                {m.warehouseName || "默认仓"} · {m.remark || "-"}
              </Text>
              <Text className="m-subtitle">{(m.createdAt || "").slice(0, 16)}</Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
