import { useCallback, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileSession } from "@/services/api";
import { ui } from "@/platform/bridge";

export default function ProfileSessionsPage() {
  const [sessions, setSessions] = useState<MobileSession[]>([]);

  const loadSessions = useCallback(async () => {
    const list = await mobileApi.mySessions().catch(() => []);
    setSessions(list || []);
  }, []);

  useDidShow(() => {
    void loadSessions();
  });

  const handleRevoke = async (sessionNo: string) => {
    const ok = await ui.confirm("强退设备", "确认将该在线设备强制下线吗？");
    if (!ok) return;
    await mobileApi.revokeSession(sessionNo);
    ui.toast("设备已下线", "success");
    void loadSessions();
  };

  const handleKickAllOthers = async () => {
    const ok = await ui.confirm("一键下线其他设备", "确认下线除当前本机外的所有登录会话吗？");
    if (!ok) return;
    await mobileApi.revokeOtherSessions();
    ui.toast("其他设备已全部下线", "success");
    void loadSessions();
  };

  const otherCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <View className="m-page">
      <MobileHeader
        title="在线登录设备"
        subtitle={`${sessions.length} 个活跃会话`}
        showBack
        right={
          otherCount > 0 ? (
            <View className="m-btn m-btn-danger" onClick={() => void handleKickAllOthers()}>
              <Text>下线其他</Text>
            </View>
          ) : undefined
        }
      />
      <View className="m-container">
        {sessions.length === 0 ? (
          <View className="m-card m-empty">
            <Text>暂无活跃设备记录</Text>
          </View>
        ) : (
          sessions.map((s) => (
            <View key={s.sessionNo} className="m-card m-row">
              <View className="m-col" style={{ gap: "3px" }}>
                <View style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <Text style={{ fontWeight: 600 }}>{s.loginIp || "未知 IP"}</Text>
                  {s.isCurrent && <Text className="m-tag m-tag-success">当前本机</Text>}
                </View>
                <Text className="m-subtitle">{(s.userAgent || "未知终端").slice(0, 48)}</Text>
                <Text className="m-subtitle">{(s.loginTime || "").slice(0, 19)}</Text>
              </View>
              {!s.isCurrent && (
                <View className="m-btn m-btn-danger" onClick={() => void handleRevoke(s.sessionNo)}>
                  <Text>下线</Text>
                </View>
              )}
            </View>
          ))
        )}
      </View>
    </View>
  );
}
