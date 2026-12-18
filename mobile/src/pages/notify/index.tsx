import { useCallback, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileNotification } from "@/services/api";
import { ui } from "@/platform/bridge";

export default function NotifyPage() {
  const [list, setList] = useState<MobileNotification[]>([]);

  const loadList = useCallback(async () => {
    const data = await mobileApi.notifications().catch(() => []);
    setList(data || []);
  }, []);

  useDidShow(() => {
    void loadList();
  });

  const handleMarkAll = async () => {
    await mobileApi.markAllRead();
    ui.toast("已全部标记为已读", "success");
    void loadList();
  };

  return (
    <View className="m-page">
      <MobileHeader
        title="消息与业务提醒"
        showBack
        right={
          <View className="m-btn m-btn-soft" onClick={() => void handleMarkAll()}>
            <Text>全部已读</Text>
          </View>
        }
      />
      <View className="m-container">
        {list.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无站内通知消息</Text></View>
        ) : (
          list.map((n) => {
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
                }}
              >
                <View className="m-row">
                  <Text style={{ fontWeight: 600 }}>{n.title}</Text>
                  <Text className={`m-tag ${read ? "m-tag-neutral" : "m-tag-brand"}`}>{read ? "已读" : "未读"}</Text>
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
