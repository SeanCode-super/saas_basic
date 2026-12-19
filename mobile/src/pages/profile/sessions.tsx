import { useCallback, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileSession } from "@/services/api";
import { ui } from "@/platform/bridge";
import { formatMobileTime, humanizeUserAgent } from "@/utils/mobileFormat";

export default function ProfileSessionsPage() {
  const [sessions, setSessions] = useState<MobileSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await mobileApi.mySessions();
      setSessions(list || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载登录设备失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => {
    void loadSessions();
  });

  const handleRevoke = async (sessionNo: string) => {
    const ok = await ui.confirm("强退设备", "确认将该在线设备强制下线吗？");
    if (!ok) return;
    try {
      await mobileApi.revokeSession(sessionNo);
      ui.toast("设备已下线", "success");
      void loadSessions();
    } catch (err) {
      void Taro.showToast({
        title: err instanceof Error ? err.message : "下线设备失败",
        icon: "none"
      });
    }
  };

  const handleKickAllOthers = async () => {
    const ok = await ui.confirm("一键下线其他设备", "确认下线除当前本机外的所有登录会话吗？");
    if (!ok) return;
    try {
      await mobileApi.revokeOtherSessions();
      ui.toast("其他设备已全部下线", "success");
      void loadSessions();
    } catch (err) {
      void Taro.showToast({
        title: err instanceof Error ? err.message : "下线其他设备失败",
        icon: "none"
      });
    }
  };

  const otherCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <View className="m-page m-page--inner">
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
        {loading && sessions.length === 0 ? (
          <View className="m-card m-empty">
            <Text>正在加载活跃设备...</Text>
          </View>
        ) : loadError && sessions.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>{loadError}</Text>
            <View className="m-btn m-btn-soft" onClick={() => void loadSessions()}>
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
                <View className="m-btn m-btn-soft" onClick={() => void loadSessions()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {sessions.length === 0 ? (
              <View className="m-card m-empty">
                <Text>暂无活跃设备记录</Text>
              </View>
            ) : (
              sessions.map((s) => (
                <View key={s.sessionNo} className="m-card m-row">
                  <View className="m-col" style={{ gap: "3px", flex: 1, minWidth: 0 }}>
                    <View style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <Text style={{ fontWeight: 600, wordBreak: "break-all" }}>{s.loginIp || "未知 IP"}</Text>
                      {s.isCurrent && <Text className="m-tag m-tag-success">当前本机</Text>}
                    </View>
                    <Text className="m-subtitle">{humanizeUserAgent(s.userAgent)}</Text>
                    <Text className="m-subtitle">{formatMobileTime(s.loginTime, true)}</Text>
                  </View>
                  {!s.isCurrent && (
                    <View className="m-btn m-btn-danger" onClick={() => void handleRevoke(s.sessionNo)}>
                      <Text>下线</Text>
                    </View>
                  )}
                </View>
              ))
            )}
          </>
        )}
      </View>
    </View>
  );
}
