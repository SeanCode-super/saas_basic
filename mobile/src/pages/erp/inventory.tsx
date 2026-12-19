import { useCallback, useEffect, useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { MobileSheet } from "@/components/ui/MobileSheet";
import { mobileApi, type MobileInventory } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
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
  const canAdjust = hasMobilePermission(user, "erp:purchase:confirm");
  const [rows, setRows] = useState<MobileInventory[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [tab, setTab] = useState<"all" | "low" | "movements">("all");
  const [kw, setKw] = useState("");
  const [loading, setLoading] = useState(canQuery);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 库存详情与快速调拨抽屉
  const [selectedItem, setSelectedItem] = useState<MobileInventory | null>(null);
  const [adjustType, setAdjustType] = useState<"IN" | "OUT">("IN");
  const [adjustQty, setAdjustQty] = useState("1");
  const [adjustRemark, setAdjustRemark] = useState("");
  const [adjusting, setAdjusting] = useState(false);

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

  const itemMovements = useMemo(() => {
    if (!selectedItem) return [];
    return movements.filter(
      (m) =>
        m.productName === selectedItem.productName &&
        (!selectedItem.warehouseName || !m.warehouseName || m.warehouseName === selectedItem.warehouseName)
    );
  }, [movements, selectedItem]);

  const openDetail = (item: MobileInventory) => {
    setSelectedItem(item);
    setAdjustType("IN");
    setAdjustQty("1");
    setAdjustRemark("");
  };

  const handleAdjustStock = async () => {
    if (!selectedItem || !canAdjust || adjusting) return;
    const qty = Number(adjustQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      ui.toast("请输入大于 0 的数量");
      return;
    }
    if (!selectedItem.productId || !selectedItem.warehouseId) {
      ui.toast("缺少商品或仓库标识，无法提交调整");
      return;
    }
    setAdjusting(true);
    try {
      await mobileApi.adjustInventory({
        productId: selectedItem.productId,
        warehouseId: selectedItem.warehouseId,
        quantity: Math.floor(qty),
        recordType: adjustType,
        remark: adjustRemark.trim() || (adjustType === "IN" ? "移动端快速入库" : "移动端快速出库")
      });
      ui.toast(adjustType === "IN" ? "入库登记成功" : "出库登记成功", "success");
      setSelectedItem(null);
      void loadData();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "库存调整失败");
    } finally {
      setAdjusting(false);
    }
  };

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
                        <View
                          key={item.id}
                          className="m-card m-col ds-card-clickable"
                          style={{ gap: "8px" }}
                          onClick={() => openDetail(item)}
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
                              {item.productName}
                            </Text>
                            <View style={{ display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                              <Text
                                style={{
                                  padding: "2px 8px",
                                  borderRadius: "999px",
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  backgroundColor: item.isLowStock ? "rgba(245, 74, 69, 0.1)" : "rgba(0, 179, 101, 0.1)",
                                  color: item.isLowStock ? "#f54a45" : "#00b365"
                                }}
                              >
                                {item.isLowStock ? "低库存预警" : "库存充足"}
                              </Text>
                              <AppIcon name="chevron-right" size={14} color="#c7c7cc" />
                            </View>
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
                    {movements.slice(0, 40).map((m, idx) => (
                      <View
                        key={m.id}
                        className="m-col"
                        style={{
                          gap: "4px",
                          padding: "13px 16px",
                          borderBottom: idx === Math.min(movements.length, 40) - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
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
                            {localizeInventoryRecordType(m.recordType)}{" "}
                            {formatMovementQty(m.recordType, m.changeQuantity ?? m.quantity)}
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

      {/* 库存商品详情与出入库登记抽屉 */}
      <MobileSheet
        visible={Boolean(selectedItem)}
        title="库存详情"
        cancelText="关闭"
        onClose={() => setSelectedItem(null)}
        footer={
          selectedItem && canAdjust && selectedItem.productId && selectedItem.warehouseId ? (
            <View className="ds-sheet-action-row">
              <View className="ds-sheet-btn is-primary" onClick={() => void handleAdjustStock()}>
                <Text>{adjusting ? "提交中..." : adjustType === "IN" ? "确认入库" : "确认出库"}</Text>
              </View>
            </View>
          ) : undefined
        }
      >
        {selectedItem ? (
          <>
            <View className="ds-detail-summary">
              <View className="m-row" style={{ alignItems: "flex-start", marginBottom: "6px" }}>
                <Text style={{ fontSize: "17px", fontWeight: 700, color: "#1f2329", flex: 1, minWidth: 0 }}>
                  {selectedItem.productName}
                </Text>
                <Text
                  style={{
                    padding: "2px 8px",
                    borderRadius: "999px",
                    fontSize: "11px",
                    fontWeight: 600,
                    backgroundColor: selectedItem.isLowStock ? "rgba(245, 74, 69, 0.1)" : "rgba(0, 179, 101, 0.1)",
                    color: selectedItem.isLowStock ? "#f54a45" : "#00b365"
                  }}
                >
                  {selectedItem.isLowStock ? "低库存预警" : "库存充足"}
                </Text>
              </View>
              <Text style={{ fontSize: "12.5px", color: "#646a73" }}>
                {selectedItem.warehouseName || "默认仓"} · SKU {selectedItem.productCode || "-"}
              </Text>
            </View>

            <View className="ds-form-section">
              <View className="ds-form-section-head">
                <Text className="ds-form-section-title">库存明细</Text>
              </View>
              <View className="ds-form-group">
                <View className="ds-form-row">
                  <Text className="ds-form-label">可用库存</Text>
                  <Text className="ds-detail-val" style={{ color: "#3370ff", fontWeight: 700 }}>
                    {selectedItem.availableQuantity} {selectedItem.unit || ""}
                  </Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">账面总库存</Text>
                  <Text className="ds-detail-val">
                    {selectedItem.stockQuantity} {selectedItem.unit || ""}
                  </Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">锁定库存</Text>
                  <Text className="ds-detail-val">
                    {selectedItem.lockedQuantity ?? 0} {selectedItem.unit || ""}
                  </Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">预警阈值</Text>
                  <Text className="ds-detail-val">
                    {selectedItem.minStock ?? "-"} {selectedItem.unit || ""}
                  </Text>
                </View>
                {selectedItem.specification ? (
                  <View className="ds-form-row">
                    <Text className="ds-form-label">规格型号</Text>
                    <Text className="ds-detail-val">{selectedItem.specification}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            {canAdjust && selectedItem.productId && selectedItem.warehouseId ? (
              <View className="ds-form-section">
                <View className="ds-form-section-head">
                  <Text className="ds-form-section-title">快速出入库登记</Text>
                </View>
                <View className="ds-form-group">
                  <View className="ds-form-row">
                    <Text className="ds-form-label">操作类型</Text>
                    <View className="ds-seg">
                      <View
                        className={`ds-seg-btn ${adjustType === "IN" ? "is-active" : ""}`}
                        onClick={() => setAdjustType("IN")}
                      >
                        <Text>入库 (+)</Text>
                      </View>
                      <View
                        className={`ds-seg-btn ${adjustType === "OUT" ? "is-active" : ""}`}
                        onClick={() => setAdjustType("OUT")}
                      >
                        <Text>出库 (-)</Text>
                      </View>
                    </View>
                  </View>
                  <View className="ds-form-row">
                    <Text className="ds-form-label">变动数量</Text>
                    <Input
                      className="ds-form-input"
                      type="number"
                      value={adjustQty}
                      onInput={(e) => setAdjustQty(e.detail.value)}
                      placeholder="输入数量"
                    />
                  </View>
                  <View className="ds-form-row">
                    <Text className="ds-form-label">变更备注</Text>
                    <Input
                      className="ds-form-input"
                      value={adjustRemark}
                      onInput={(e) => setAdjustRemark(e.detail.value)}
                      placeholder="选填，如：盘点补录"
                    />
                  </View>
                </View>
              </View>
            ) : null}

            <View className="ds-form-section">
              <View className="ds-form-section-head">
                <Text className="ds-form-section-title">本品近期流水</Text>
                <Text className="ds-form-section-hint">{itemMovements.length} 条</Text>
              </View>
              {itemMovements.length === 0 ? (
                <View className="m-card m-empty" style={{ padding: "18px 12px", color: "#8f959e" }}>
                  <Text>暂无该商品近期变动流水</Text>
                </View>
              ) : (
                <View className="ds-timeline">
                  {itemMovements.slice(0, 10).map((m) => (
                    <View key={m.id} className="ds-timeline-item">
                      <View className="ds-timeline-dot-col">
                        <View className={`ds-timeline-dot ${isInboundInventoryType(m.recordType) ? "is-success" : "is-warn"}`} />
                      </View>
                      <View className="ds-timeline-body">
                        <View className="m-row">
                          <Text className={`m-tag ${inventoryRecordTagClass(m.recordType)}`}>
                            {localizeInventoryRecordType(m.recordType)}{" "}
                            {formatMovementQty(m.recordType, m.changeQuantity ?? m.quantity)}
                          </Text>
                          <Text style={{ fontSize: "11.5px", color: "#8f959e", fontVariantNumeric: "tabular-nums" }}>
                            {formatMobileTime(m.createdAt)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: "12.5px", color: "#646a73" }}>{m.remark || "-"}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </>
        ) : null}
      </MobileSheet>
    </View>
  );
}
