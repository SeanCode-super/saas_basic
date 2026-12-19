import { useCallback, useEffect, useMemo, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Picker, Text, View } from "@tarojs/components";
import {
  apiListAllReFilings,
  apiMarkReFilingVisited,
  apiRenewReFiling,
  type ReMobileFilingRecord
} from "@/services/real-estate";
import { reGet } from "@/utils/re-queues";
import { AppIcon } from "@/components/AppIcon";
import { ReMobileFilingSheet } from "./ReMobileFilingSheet";
import "./mobile-extra-b.scss";

export function ReMobileFilingCenter() {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<ReMobileFilingRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "EXPIRING" | "VISITED" | "EXPIRED">("ALL");
  const [keyword, setKeyword] = useState("");
  const [actingId, setActingId] = useState<number | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [customers, setCustomers] = useState<any[]>([]);
  const [pickedOppId, setPickedOppId] = useState(0);

  const kpis = useMemo(() => {
    let active = 0,
      expiring = 0,
      visited = 0,
      expired = 0;
    for (const r of rows) {
      const st = String(r.effectiveStatus || "").toUpperCase();
      const hrs = Number(r.remainingHours ?? 999);
      if (st === "VISITED") visited++;
      else if (st === "EXPIRED" || hrs <= 0) expired++;
      else {
        active++;
        if (hrs <= 48) expiring++;
      }
    }
    return { total: rows.length, active, expiring, visited, expired };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return rows.filter((r) => {
      const st = String(r.effectiveStatus || "").toUpperCase();
      const hrs = Number(r.remainingHours ?? 999);
      if (statusFilter === "ACTIVE" && (st === "VISITED" || st === "EXPIRED" || hrs <= 0)) return false;
      if (statusFilter === "EXPIRING" && !(st !== "VISITED" && st !== "EXPIRED" && hrs > 0 && hrs <= 48)) return false;
      if (statusFilter === "VISITED" && st !== "VISITED") return false;
      if (statusFilter === "EXPIRED" && !(st === "EXPIRED" || (st !== "VISITED" && hrs <= 0))) return false;
      if (kw) {
        const hay = `${r.projectName || ""} ${r.customerName || ""} ${r.customerPhoneMasked || ""} ${r.advisorName || ""}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, keyword]);

  const selectedOpp = useMemo(
    () => customers.find((c) => Number(c.id) === Number(pickedOppId)) || null,
    [customers, pickedOppId]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      setRows((await apiListAllReFilings()) || []);
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "报备台账读取失败", icon: "none" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openNewFiling = async () => {
    let list = customers;
    if (!list.length) {
      try {
        const res: any = await reGet("opportunities", { page: 1, size: 100 });
        list = Array.isArray(res) ? res : res?.records || res?.rows || [];
        setCustomers(list);
      } catch {
        list = [];
      }
    }
    if (!list.length) {
      void Taro.showToast({ title: "暂无可报备客户，请先新建客户", icon: "none" });
      return;
    }
    if (!pickedOppId) setPickedOppId(Number(list[0].id));
    setSheetVisible(true);
  };

  const handleRenew = async (row: ReMobileFilingRecord) => {
    if (actingId) return;
    setActingId(row.id);
    try {
      await apiRenewReFiling(row.id, 15);
      void Taro.showToast({ title: "已一键续报保护期", icon: "success" });
      await loadAll();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "续报失败", icon: "none" });
    } finally {
      setActingId(null);
    }
  };

  const handleVisited = async (row: ReMobileFilingRecord) => {
    if (actingId) return;
    setActingId(row.id);
    try {
      await apiMarkReFilingVisited(row.id);
      void Taro.showToast({ title: "已确认客户到访", icon: "success" });
      await loadAll();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "更新失败", icon: "none" });
    } finally {
      setActingId(null);
    }
  };

  const copyTemplate = (row: ReMobileFilingRecord) => {
    const text = [
      `【新房报备】${row.projectName || "-"}`,
      `客户称呼：${row.customerName || "-"}`,
      `客户电话：${row.customerPhoneMasked || "现场核验"}`,
      `预计到访：${(row.expectedVisitAt || "").replace("T", " ").slice(0, 16) || "近期到访"}`,
      `保护截止：${(row.expiresAt || "").replace("T", " ").slice(0, 16) || "-"}`,
      `渠道顾问：${row.advisorName || "-"}`
    ].join("\n");
    void Taro.setClipboardData({
      data: text,
      success: () => {
        void Taro.showToast({ title: "微信报备话术已复制", icon: "success" });
      }
    });
  };

  const statusBadge = (row: ReMobileFilingRecord) => {
    const st = String(row.effectiveStatus || "").toUpperCase();
    const hrs = Number(row.remainingHours ?? 999);
    if (st === "VISITED") return { text: "已到访确认", cls: "visited" };
    if (st === "EXPIRED" || hrs <= 0) return { text: "保护已失效", cls: "expired" };
    if (hrs <= 48) return { text: `剩 ${Math.max(1, Math.round(hrs))}h 到期`, cls: "expiring" };
    return { text: `保护中 · 剩 ${Math.ceil(hrs / 24)} 天`, cls: "active" };
  };

  return (
    <View className="fc-wrap">
      <View className="fc-kpi-grid">
        <View className={`fc-kpi${statusFilter === "ALL" ? " on" : ""}`} onClick={() => setStatusFilter("ALL")}>
          <Text className="fc-kpi-num">{kpis.total}</Text>
          <Text className="fc-kpi-lbl">全部报备</Text>
        </View>
        <View className={`fc-kpi${statusFilter === "ACTIVE" ? " on" : ""}`} onClick={() => setStatusFilter("ACTIVE")}>
          <Text className="fc-kpi-num primary">{kpis.active}</Text>
          <Text className="fc-kpi-lbl">保护期中</Text>
        </View>
        <View className={`fc-kpi${statusFilter === "EXPIRING" ? " on" : ""}`} onClick={() => setStatusFilter("EXPIRING")}>
          <Text className="fc-kpi-num warn">{kpis.expiring}</Text>
          <Text className="fc-kpi-lbl">48h临期</Text>
        </View>
        <View className={`fc-kpi${statusFilter === "VISITED" ? " on" : ""}`} onClick={() => setStatusFilter("VISITED")}>
          <Text className="fc-kpi-num ok">{kpis.visited}</Text>
          <Text className="fc-kpi-lbl">已到访</Text>
        </View>
      </View>

      <View className="fc-toolbar">
        <Input
          value={keyword}
          onInput={(e) => setKeyword(e.detail.value)}
          className="fc-search"
          placeholder="搜楼盘 / 客户 / 顾问"
        />
        <Button className="fc-new-btn" onClick={() => void openNewFiling()}>
          + 新建报备
        </Button>
      </View>

      {customers.length > 0 && sheetVisible && (
        <View className="fc-opp-bar">
          <Picker
            mode="selector"
            range={customers}
            rangeKey="title"
            value={Math.max(0, customers.findIndex((c) => Number(c.id) === Number(pickedOppId)))}
            onChange={(e) => {
              const idx = Number(e.detail.value ?? 0);
              if (customers[idx]) setPickedOppId(Number(customers[idx].id));
            }}
          >
            <View className="fc-opp-picker">
              <Text className="fc-opp-label">报备客户</Text>
              <View className="fc-opp-val-wrap">
                <Text className="fc-opp-val">{selectedOpp?.title || "点击切换客户"}</Text>
                <AppIcon name="chevron-right" size={14} />
              </View>
            </View>
          </Picker>
        </View>
      )}

      {loading && !rows.length ? (
        <View className="fc-empty">正在读取报备与保护期台账…</View>
      ) : !filteredRows.length ? (
        <View className="fc-empty">
          <Text>当前筛选下暂无楼盘报备记录</Text>
          <Button className="fc-new-btn" style={{ marginTop: "10px" }} onClick={() => void openNewFiling()}>
            发起首笔报备
          </Button>
        </View>
      ) : (
        filteredRows.map((row) => {
          const badge = statusBadge(row);
          return (
            <View key={row.id} className="fc-card">
              <View className="fc-card-top">
                <Text className="fc-proj">{row.projectName || "在售楼盘"}</Text>
                <Text className={`fc-badge ${badge.cls}`}>{badge.text}</Text>
              </View>
              <Text className="fc-meta">
                客户：{row.customerName || "-"}（{row.customerPhoneMasked || "隐号保护"}）
              </Text>
              <Text className="fc-meta">
                顾问：{row.advisorName || "-"} · 保护至 {(row.expiresAt || "-").replace("T", " ").slice(0, 16)}
              </Text>
              <View className="fc-actions">
                <Button className="fc-act" onClick={() => copyTemplate(row)}>
                  复制报备话术
                </Button>
                {row.effectiveStatus !== "VISITED" && (
                  <Button
                    className="fc-act warn"
                    disabled={actingId === row.id}
                    onClick={() => void handleRenew(row)}
                  >
                    一键续报
                  </Button>
                )}
                {row.effectiveStatus !== "VISITED" && (
                  <Button
                    className="fc-act ok"
                    disabled={actingId === row.id}
                    onClick={() => void handleVisited(row)}
                  >
                    标记已到访
                  </Button>
                )}
              </View>
            </View>
          );
        })
      )}

      <ReMobileFilingSheet
        visible={sheetVisible}
        onUpdateVisible={setSheetVisible}
        opportunityId={pickedOppId || undefined}
        customerName={selectedOpp?.primaryCustomerName || selectedOpp?.title}
        customerPhoneMasked={selectedOpp?.primaryCustomerPhoneMasked || ""}
        advisorName={selectedOpp?.ownerUserName}
        onUpdated={() => void loadAll()}
      />
    </View>
  );
}

export default ReMobileFilingCenter;
