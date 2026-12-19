import { useCallback, useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileInventory } from "@/services/api";
import {
  formatMobileTime,
  inventoryRecordTagClass,
  isInboundInventoryType,
  isOutboundInventoryType,
  localizeInventoryRecordType
} from "@/utils/mobileFormat";

interface StockMovementRow {
  id: number;
  productName?: string;
  warehouseName?: string;
  recordType?: string;
  changeQuantity?: number;
  quantity?: number;
  remark?: string;
  createdAt?: string;
}

function formatMovementQty(recordType?: string, rawQty?: number): string {
  const qty = Number(rawQty ?? 0);
  if (qty <= 0) return String(qty);
  if (isInboundInventoryType(recordType)) return `+${qty}`;
  if (isOutboundInventoryType(recordType)) return `-${qty}`;
  return String(qty);
}

export default function ErpInventoryPage() {
  const [rows, setRows] = useState<MobileInventory[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [tab, setTab] = useState<"all" | "low" | "movements">("all");
  const [kw, setKw] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [inv, recs] = await Promise.all([
        mobileApi.inventory(),
        mobileApi.inventoryRecords()
      ]);
      setRows(inv || []);
      setMovements(recs || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载库存数据失败，请稍后重试");
    } finally {
      setLoading(false);
    }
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

  const hasData = rows.length > 0 || movements.length > 0;

  return (
    <View className="m-page m-page--inner">
      <MobileHeader title="ERP 实时库存" subtitle={`共 ${rows.length} 项库存 · ${movements.length} 条流水`} showBack />
      <View className="m-container">
        <View className="m-seg">
          <View className={`m-seg-item ${tab === "all" ? "m-seg-active" : ""}`} style={{ whiteSpace: "nowrap" }} onClick={() => setTab("all")}>
            <Text>全部 ({rows.length})</Text>
          </View>
          <View className={`m-seg-item ${tab === "low" ? "m-seg-active" : ""}`} style={{ whiteSpace: "nowrap" }} onClick={() => setTab("low")}>
            <Text>预警 ({rows.filter((r) => r.isLowStock).length})</Text>
          </View>
          <View className={`m-seg-item ${tab === "movements" ? "m-seg-active" : ""}`} style={{ whiteSpace: "nowrap" }} onClick={() => setTab("movements")}>
            <Text>流水 ({movements.length})</Text>
          </View>
        </View>

        {loading && !hasData ? (
          <View className="m-card m-empty">
            <Text>正在加载实时库存...</Text>
          </View>
        ) : loadError && !hasData ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>{loadError}</Text>
            <View className="m-btn m-btn-soft" onClick={() => void loadData()}>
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
                <View className="m-btn m-btn-soft" onClick={() => void loadData()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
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
                      <View className="m-row" style={{ alignItems: "flex-start" }}>
                        <Text style={{ fontWeight: 600, flex: 1, minWidth: 0, wordBreak: "break-word" }}>
                          {item.productName}
                        </Text>
                        <Text className={`m-tag ${item.isLowStock ? "m-tag-danger" : "m-tag-success"}`}>
                          {item.isLowStock ? "低库存预警" : "库存充足"}
                        </Text>
                      </View>
                      <View className="m-row" style={{ flexWrap: "wrap", rowGap: "4px" }}>
                        <Text className="m-subtitle" style={{ flex: 1, minWidth: "140px", whiteSpace: "normal", wordBreak: "break-word" }}>
                          {item.warehouseName || "默认仓"} · {item.productCode || "-"}
                        </Text>
                        <Text style={{ fontWeight: 700, color: "#1677ff", flexShrink: 0, whiteSpace: "nowrap" }}>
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
                  <View className="m-row" style={{ alignItems: "flex-start" }}>
                    <Text style={{ fontWeight: 600, flex: 1, minWidth: 0, wordBreak: "break-word" }}>
                      {m.productName || "库存调整"}
                    </Text>
                    <Text className={`m-tag ${inventoryRecordTagClass(m.recordType)}`}>
                      {localizeInventoryRecordType(m.recordType)} {formatMovementQty(m.recordType, m.changeQuantity ?? m.quantity)}
                    </Text>
                  </View>
                  <Text className="m-subtitle" style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
                    {m.warehouseName || "默认仓"} · {m.remark || "-"}
                  </Text>
                  <Text className="m-subtitle">{formatMobileTime(m.createdAt)}</Text>
                </View>
              ))
            )}
          </>
        )}
      </View>
    </View>
  );
}
