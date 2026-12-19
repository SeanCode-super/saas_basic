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
            <View
              className="ds-nav-right"
              style={{ color: "#f54a45" }}
              onClick={() => void handleKickAllOthers()}
            >
              <Text>下线其他</Text>
            </View>
          ) : undefined
        }
      />
      <View className="m-container">
        {loading && sessions.length === 0 ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载活跃设备...</Text>
          </View>
        ) : loadError && sessions.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadSessions()}>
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
                <View className="ds-soft-pill" onClick={() => void loadSessions()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {sessions.length === 0 ? (
              <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                <Text>暂无活跃设备记录</Text>
              </View>
            ) : (
              <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
                {sessions.map((s, idx) => (
                  <View
                    key={s.sessionNo}
                    className="m-row"
                    style={{
                      padding: "14px 16px",
                      gap: "12px",
                      borderBottom: idx === sessions.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
                    }}
                  >
                    <View className="m-col" style={{ gap: "3px", flex: 1, minWidth: 0 }}>
                      <View style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <Text
                          style={{
                            fontSize: "15px",
                            fontWeight: 600,
                            color: "#1f2329",
                            wordBreak: "break-all"
                          }}
                        >
                          {s.loginIp || "未知 IP"}
                        </Text>
                        {s.isCurrent && (
                          <Text
                            style={{
                              padding: "2px 8px",
                              borderRadius: "999px",
                              backgroundColor: "rgba(0, 179, 101, 0.1)",
                              color: "#00b365",
                              fontSize: "11px",
                              fontWeight: 600
                            }}
                          >
                            当前本机
                          </Text>
                        )}
                      </View>
                      <Text style={{ fontSize: "12.5px", color: "#646a73" }}>
                        {humanizeUserAgent(s.userAgent)}
                      </Text>
                      <Text
                        style={{
                          fontSize: "12px",
                          color: "#8f959e",
                          fontVariantNumeric: "tabular-nums"
                        }}
                      >
                        {formatMobileTime(s.loginTime, true)}
                      </Text>
                    </View>
                    {!s.isCurrent && (
                      <View
                        style={{
                          height: "30px",
                          padding: "0 12px",
                          borderRadius: "8px",
                          backgroundColor: "rgba(245, 74, 69, 0.1)",
                          color: "#f54a45",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0
                        }}
                        onClick={() => void handleRevoke(s.sessionNo)}
                      >
                        <Text>下线</Text>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}
