import { useCallback, useEffect, useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileInventory } from "@/services/api";
import { nav } from "@/platform/bridge";
import {
  formatMobileTime,
  inventoryRecordTagClass,
  isInboundInventoryType,
  isOutboundInventoryType,
  localizeInventoryRecordType
} from "@/utils/mobileFormat";
import { getCurrentMobileUser, hasMobilePermission, useMobileUser } from "@/utils/permissions";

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
  const user = useMobileUser();
  const canQuery = hasMobilePermission(user, "erp:inventory:query");
  const [rows, setRows] = useState<MobileInventory[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [tab, setTab] = useState<"all" | "low" | "movements">("all");
  const [kw, setKw] = useState("");
  const [loading, setLoading] = useState(canQuery);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!hasMobilePermission(getCurrentMobileUser(), "erp:inventory:query")) {
      setRows([]);
      setMovements([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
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

  useEffect(() => {
    if (!canQuery) {
      setRows([]);
      setMovements([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    void loadData();
  }, [canQuery, loadData]);

  useDidShow(() => {
    if (!canQuery) {
      setRows([]);
      setMovements([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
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
      <MobileHeader
        title="ERP 实时库存"
        subtitle={canQuery ? `共 ${rows.length} 项库存 · ${movements.length} 条流水` : "暂无访问权限"}
        showBack
      />
      <View className="m-container">
        {!canQuery ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#8f959e" }}>
            <AppIcon name="lock" size={28} color="#94a3b8" />
            <Text style={{ fontSize: "14px", fontWeight: 500, color: "#646a73" }}>当前账号暂无仓储库存查看权限</Text>
            <Text style={{ fontSize: "12.5px", color: "#8f959e" }}>如需查看库存或出入库流水，请联系管理员开通对应权限</Text>
            <View className="ds-soft-pill" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : (
          <>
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
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载实时库存...</Text>
          </View>
        ) : loadError && !hasData ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadData()}>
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
                <View className="ds-soft-pill" onClick={() => void loadData()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {tab !== "movements" ? (
              <>
                <View
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    height: "40px",
                    padding: "0 14px",
                    borderRadius: "9999px",
                    backgroundColor: "#ffffff",
                    boxShadow: "var(--ds-shadow-card)"
                  }}
                >
                  <AppIcon name="search" size={16} color="#8f959e" />
                  <Input
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: "36px",
                      fontSize: "14px",
                      color: "#1f2329",
                      backgroundColor: "transparent",
                      border: "none"
                    }}
                    value={kw}
                    onInput={(e) => setKw(e.detail.value)}
                    placeholder="搜索商品名称、SKU 或仓库..."
                  />
                </View>
                {filtered.length === 0 ? (
                  <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                    <Text>暂无符合条件的库存记录</Text>
                  </View>
                ) : (
                  filtered.map((item) => (
                    <View key={item.id} className="m-card m-col" style={{ gap: "8px" }}>
                      <View className="m-row" style={{ alignItems: "flex-start" }}>
                        <Text
                          style={{
                            fontWeight: 600,
                            fontSize: "15px",
                            color: "#1f2329",
                            flex: 1,
                            minWidth: 0,
                            wordBreak: "break-word"
                          }}
                        >
                          {item.productName}
                        </Text>
                        <Text
                          style={{
                            padding: "2px 8px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: 600,
                            flexShrink: 0,
                            backgroundColor: item.isLowStock ? "rgba(245, 74, 69, 0.1)" : "rgba(0, 179, 101, 0.1)",
                            color: item.isLowStock ? "#f54a45" : "#00b365"
                          }}
                        >
                          {item.isLowStock ? "低库存预警" : "库存充足"}
                        </Text>
                      </View>
                      <View
                        className="m-row"
                        style={{
                          flexWrap: "wrap",
                          rowGap: "4px",
                          paddingTop: "8px",
                          borderTop: "0.5px solid rgba(60, 60, 67, 0.09)"
                        }}
                      >
                        <Text
                          style={{
                            fontSize: "12.5px",
                            color: "#646a73",
                            flex: 1,
                            minWidth: "140px",
                            whiteSpace: "normal",
                            wordBreak: "break-word"
                          }}
                        >
                          {item.warehouseName || "默认仓"} · {item.productCode || "-"}
                        </Text>
                        <Text
                          style={{
                            fontWeight: 700,
                            fontSize: "14px",
                            color: "#3370ff",
                            flexShrink: 0,
                            whiteSpace: "nowrap",
                            fontVariantNumeric: "tabular-nums"
                          }}
                        >
                          可用 {item.availableQuantity} / {item.stockQuantity} {item.unit || ""}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </>
            ) : movements.length === 0 ? (
              <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                <Text>暂无库存变动流水</Text>
              </View>
            ) : (
              <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
                {movements.slice(0, 40).map((m, idx, arr) => (
                  <View
                    key={m.id}
                    className="m-col"
                    style={{
                      gap: "4px",
                      padding: "13px 16px",
                      borderBottom: idx === arr.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
                    }}
                  >
                    <View className="m-row" style={{ alignItems: "flex-start" }}>
                      <Text
                        style={{
                          fontWeight: 600,
                          fontSize: "15px",
                          color: "#1f2329",
                          flex: 1,
                          minWidth: 0,
                          wordBreak: "break-word"
                        }}
                      >
                        {m.productName || "库存调整"}
                      </Text>
                      <Text className={`m-tag ${inventoryRecordTagClass(m.recordType)}`}>
                        {localizeInventoryRecordType(m.recordType)} {formatMovementQty(m.recordType, m.changeQuantity ?? m.quantity)}
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontSize: "12.5px",
                        color: "#646a73",
                        whiteSpace: "normal",
                        wordBreak: "break-word"
                      }}
                    >
                      {m.warehouseName || "默认仓"} · {m.remark || "-"}
                    </Text>
                    <Text style={{ fontSize: "12px", color: "#8f959e", fontVariantNumeric: "tabular-nums" }}>
                      {formatMobileTime(m.createdAt)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
          </>
        )}
      </View>
    </View>
  );
}
