import { useCallback, useRef, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro, { useDidShow, useReachBottom } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileNotification } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatMobileTime } from "@/utils/mobileFormat";

type CatKey = "ALL" | "WORKFLOW" | "AUDIT" | "SYSTEM";

const PAGE_SIZE = 20;

function isNotificationRead(n: MobileNotification): boolean {
  if (n.readStatus !== undefined && n.readStatus !== null) {
    return Number(n.readStatus) === 1;
  }
  return Boolean(n.isRead ?? n.read);
}

export default function NotifyPage() {
  const [list, setList] = useState<MobileNotification[]>([]);
  const [category, setCategory] = useState<CatKey>("ALL");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const loadPage = useCallback(async (targetCat: CatKey, targetPage: number, append: boolean) => {
    const seq = ++reqSeqRef.current;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const res = await mobileApi.notificationsPage({
        category: targetCat === "ALL" ? undefined : targetCat,
        page: targetPage,
        size: PAGE_SIZE
      });
      if (seq !== reqSeqRef.current) return;
      const rows = Array.isArray(res?.records) ? res.records : [];
      setList((prev) => {
        if (!append) return rows;
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...rows.filter((item) => !seen.has(item.id))];
      });
      setPage(Number(res?.page ?? targetPage));
      setTotal(Number(res?.total ?? rows.length));
      setHasMore(Boolean(res?.hasMore));
      setUnreadCount(Number(res?.unreadCount ?? 0));
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setLoadError(err instanceof Error ? err.message : "加载通知消息失败，请稍后重试");
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useDidShow(() => {
    void loadPage(category, 1, false);
  });

  useReachBottom(() => {
    if (hasMore && !loading && !loadingMore) {
      void loadPage(category, page + 1, true);
    }
  });

  const handleCategoryChange = (nextCat: CatKey) => {
    if (nextCat === category) return;
    setCategory(nextCat);
    setList([]);
    setPage(1);
    setHasMore(false);
    void loadPage(nextCat, 1, false);
  };

  const handleMarkAll = async () => {
    try {
      await mobileApi.markAllRead();
      setList((prev) => prev.map((item) => ({ ...item, readStatus: 1, isRead: true, read: true })));
      setUnreadCount(0);
      ui.toast("已全部标记为已读", "success");
    } catch (err) {
      void Taro.showToast({
        title: err instanceof Error ? err.message : "全部已读操作失败",
        icon: "none"
      });
    }
  };

  const handleItemClick = async (n: MobileNotification, read: boolean) => {
    if (!read) {
      setList((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, readStatus: 1, isRead: true, read: true } : item))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      try {
        await mobileApi.markRead(n.id);
      } catch (err) {
        void Taro.showToast({
          title: err instanceof Error ? err.message : "标记已读失败",
          icon: "none"
        });
        void loadPage(category, 1, false);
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
        subtitle={
          category === "ALL"
            ? unreadCount > 0
              ? `${unreadCount} 条未读 · 共 ${total} 条`
              : `共 ${total} 条 · 已全部阅读`
            : `当前分类共 ${total} 条`
        }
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
              onClick={() => handleCategoryChange(t.k)}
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
            <View className="ds-soft-pill" onClick={() => void loadPage(category, 1, false)}>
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
                <View className="ds-soft-pill" onClick={() => void loadPage(category, page, false)}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {list.length === 0 ? (
              <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                <Text>当前分类暂无通知消息</Text>
              </View>
            ) : (
              <>
                <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
                  {list.map((n, idx) => {
                    const read = isNotificationRead(n);
                    return (
                      <View
                        key={n.id}
                        className="m-col"
                        style={{
                          gap: "5px",
                          padding: "13px 16px",
                          borderBottom: idx === list.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)",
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

                <View style={{ display: "flex", justifyContent: "center", padding: "6px 0 12px" }}>
                  {hasMore ? (
                    <View
                      className="ds-soft-pill"
                      onClick={() => {
                        if (!loadingMore) void loadPage(category, page + 1, true);
                      }}
                    >
                      <Text>{loadingMore ? "正在加载更多..." : `加载更多（已显示 ${list.length} / ${total}）`}</Text>
                    </View>
                  ) : (
                    <Text style={{ fontSize: "12px", color: "#8f959e" }}>
                      已显示全部 {total} 条消息
                    </Text>
                  )}
                </View>
              </>
            )}
          </>
        )}
      </View>
    </View>
  );
}
