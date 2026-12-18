import { useCallback, useMemo, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileNotification } from "@/services/api";
import { nav, ui } from "@/platform/bridge";

type CatKey = "ALL" | "WORKFLOW" | "AUDIT" | "SYSTEM";

export default function NotifyPage() {
  const [list, setList] = useState<MobileNotification[]>([]);
  const [category, setCategory] = useState<CatKey>("ALL");

  const loadList = useCallback(async () => {
    const data = await mobileApi.notifications().catch(() => []);
    setList(data || []);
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
    await mobileApi.markAllRead();
    ui.toast("已全部标记为已读", "success");
    void loadList();
  };

  return (
    <View className="m-page">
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
                onClick={async () => {
                  if (!read) {
                    await mobileApi.markRead(n.id);
                    void loadList();
                  }
                  if ((n.category || "").toUpperCase() === "WORKFLOW") {
                    nav.to("/pages/workflow/list");
                  }
                }}
              >
                <View className="m-row">
                  <Text style={{ fontWeight: 600 }}>{n.title}</Text>
                  <Text className={`m-tag ${read ? "m-tag-neutral" : "m-tag-brand"}`}>
                    {read ? "已读" : "未读"}
                  </Text>
                </View>
                {n.content && <Text className="m-subtitle">{n.content}</Text>}
                <Text className="m-subtitle">{(n.createdAt || "").slice(0, 16)}</Text>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}
