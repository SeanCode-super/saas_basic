import { useCallback, useMemo, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileNotification } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatMobileTime } from "@/utils/mobileFormat";

type CatKey = "ALL" | "WORKFLOW" | "AUDIT" | "SYSTEM";

export default function NotifyPage() {
  const [list, setList] = useState<MobileNotification[]>([]);
  const [category, setCategory] = useState<CatKey>("ALL");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await mobileApi.notifications();
      setList(data || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载通知消息失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => {
    void loadList();
  });

  const filtered = useMemo(() => {
    if (category === "ALL") return list;
    return list.filter((n) => (n.category || "SYSTEM").toUpperCase() === category);
  }, [category, list]);

  const unreadCount = useMemo(
    () => list.filter((n) => !Boolean(n.isRead ?? n.read)).length,
    [list]
  );

  const handleMarkAll = async () => {
    try {
      await mobileApi.markAllRead();
      ui.toast("已全部标记为已读", "success");
      void loadList();
    } catch (err) {
      void Taro.showToast({
        title: err instanceof Error ? err.message : "全部已读操作失败",
        icon: "none"
      });
    }
  };

  const handleItemClick = async (n: MobileNotification, read: boolean) => {
    if (!read) {
      try {
        await mobileApi.markRead(n.id);
        void loadList();
      } catch (err) {
        void Taro.showToast({
          title: err instanceof Error ? err.message : "标记已读失败",
          icon: "none"
        });
      }
    }
    if ((n.category || "").toUpperCase() === "WORKFLOW") {
      nav.switchTab("/pages/workflow/list");
    }
  };

  return (
    <View className="m-page m-page--inner">
      <MobileHeader
        title="消息与业务提醒"
        subtitle={unreadCount > 0 ? `${unreadCount} 条未读` : "已全部阅读"}
        showBack
        right={
          <View className="ds-nav-right" onClick={() => void handleMarkAll()}>
            <AppIcon name="check-circle" size={15} color="#3370ff" />
            <Text>全部已读</Text>
          </View>
        }
      />
      <View className="m-container">
        <View className="m-seg">
          {(
            [
              { k: "ALL", l: "全部" },
              { k: "WORKFLOW", l: "审批" },
              { k: "AUDIT", l: "安全" },
              { k: "SYSTEM", l: "系统" }
            ] as Array<{ k: CatKey; l: string }>
          ).map((t) => (
            <View
              key={t.k}
              className={`m-seg-item ${category === t.k ? "m-seg-active" : ""}`}
              onClick={() => setCategory(t.k)}
            >
              <Text>{t.l}</Text>
            </View>
          ))}
        </View>

        {loading && list.length === 0 ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载通知消息...</Text>
          </View>
        ) : loadError && list.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadList()}>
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
                <View className="ds-soft-pill" onClick={() => void loadList()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {filtered.length === 0 ? (
              <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                <Text>当前分类暂无通知消息</Text>
              </View>
            ) : (
              <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
                {filtered.map((n, idx) => {
                  const read = Boolean(n.isRead ?? n.read);
                  return (
                    <View
                      key={n.id}
                      className="m-col"
                      style={{
                        gap: "5px",
                        padding: "13px 16px",
                        borderBottom: idx === filtered.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)",
                        cursor: "pointer"
                      }}
                      onClick={() => void handleItemClick(n, read)}
                    >
                      <View className="m-row" style={{ alignItems: "flex-start" }}>
                        <View style={{ display: "flex", alignItems: "center", gap: "7px", flex: 1, minWidth: 0 }}>
                          {!read && (
                            <View
                              style={{
                                width: "7px",
                                height: "7px",
                                borderRadius: "999px",
                                backgroundColor: "#3370ff",
                                flexShrink: 0
                              }}
                            />
                          )}
                          <Text
                            style={{
                              fontWeight: read ? 500 : 600,
                              fontSize: "15px",
                              color: read ? "#646a73" : "#1f2329",
                              flex: 1,
                              minWidth: 0,
                              wordBreak: "break-word"
                            }}
                          >
                            {n.title}
                          </Text>
                        </View>
                        <Text
                          style={{
                            padding: "2px 8px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: 600,
                            flexShrink: 0,
                            backgroundColor: read ? "#f5f6f8" : "rgba(51, 112, 255, 0.09)",
                            color: read ? "#8f959e" : "#3370ff"
                          }}
                        >
                          {read ? "已读" : "未读"}
                        </Text>
                      </View>
                      {n.content && (
                        <Text
                          style={{
                            fontSize: "13px",
                            color: "#646a73",
                            lineHeight: 1.5,
                            whiteSpace: "normal",
                            wordBreak: "break-word"
                          }}
                        >
                          {n.content}
                        </Text>
                      )}
                      <Text style={{ fontSize: "12px", color: "#8f959e", fontVariantNumeric: "tabular-nums" }}>
                        {formatMobileTime(n.createdAt)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}
