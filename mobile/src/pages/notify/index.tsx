import { useCallback, useMemo, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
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
          <View className="m-btn m-btn-soft" onClick={() => void handleMarkAll()}>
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
          <View className="m-card m-empty">
            <Text>正在加载通知消息...</Text>
          </View>
        ) : loadError && list.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>{loadError}</Text>
            <View className="m-btn m-btn-soft" onClick={() => void loadList()}>
              <Text>重新加载</Text>
            </View>
          </View>
        ) : (
          <>
            {loadError && (
              <View className="m-card m-row">
                <Text className="m-subtitle" style={{ color: "#dc2626" }}>
                  {loadError}
                </Text>
                <View className="m-btn m-btn-soft" onClick={() => void loadList()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {filtered.length === 0 ? (
              <View className="m-card m-empty">
                <Text>当前分类暂无通知消息</Text>
              </View>
            ) : (
              filtered.map((n) => {
                const read = Boolean(n.isRead ?? n.read);
                return (
                  <View
                    key={n.id}
                    className="m-card m-col"
                    style={{ gap: "6px" }}
                    onClick={() => void handleItemClick(n, read)}
                  >
                    <View className="m-row" style={{ alignItems: "flex-start" }}>
                      <Text style={{ fontWeight: 600, flex: 1, minWidth: 0, wordBreak: "break-word" }}>{n.title}</Text>
                      <Text className={`m-tag ${read ? "m-tag-neutral" : "m-tag-brand"}`}>
                        {read ? "已读" : "未读"}
                      </Text>
                    </View>
                    {n.content && <Text className="m-subtitle" style={{ whiteSpace: "normal", wordBreak: "break-word" }}>{n.content}</Text>}
                    <Text className="m-subtitle">{formatMobileTime(n.createdAt)}</Text>
                  </View>
                );
              })
            )}
          </>
        )}
      </View>
    </View>
  );
}
