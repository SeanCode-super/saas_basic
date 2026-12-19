import { useCallback, useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileContactUser } from "@/services/api";
import { ui } from "@/platform/bridge";

export default function ContactPage() {
  const [users, setUsers] = useState<MobileContactUser[]>([]);
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await mobileApi.contacts();
      setUsers(list || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载企业通讯录失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useDidShow(() => {
    void loadContacts();
  });

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return users;
    return users.filter(
      (u) =>
        (u.nickname || "").toLowerCase().includes(kw) ||
        (u.username || "").toLowerCase().includes(kw) ||
        (u.deptName || "").toLowerCase().includes(kw) ||
        (u.mobile || u.phone || "").includes(kw)
    );
  }, [users, keyword]);

  return (
    <View className="m-page">
      <MobileHeader title="企业通讯录" subtitle={`${filtered.length} 位成员`} />
      <View className="m-container">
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
            value={keyword}
            onInput={(e) => setKeyword(e.detail.value)}
            placeholder="搜索姓名、部门或手机号..."
          />
        </View>
        {loading && users.length === 0 ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载通讯录...</Text>
          </View>
        ) : loadError && users.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadContacts()}>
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
                <View className="ds-soft-pill" onClick={() => void loadContacts()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {filtered.length === 0 ? (
              <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                <Text>未找到匹配的组织成员</Text>
              </View>
            ) : (
              <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
                {filtered.map((u, idx) => {
                  const phone = u.mobile || u.phone || "";
                  const displayName = u.nickname || u.username;
                  const avatarText = (displayName || "成").slice(0, 1).toUpperCase();
                  return (
                    <View
                      key={u.id}
                      className="m-row"
                      style={{
                        padding: "13px 16px",
                        gap: "12px",
                        borderBottom: idx === filtered.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
                      }}
                    >
                      <View
                        style={{
                          width: "38px",
                          height: "38px",
                          borderRadius: "12px",
                          backgroundColor: "rgba(51, 112, 255, 0.09)",
                          color: "#3370ff",
                          fontSize: "15px",
                          fontWeight: 600,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0
                        }}
                      >
                        <Text>{avatarText}</Text>
                      </View>
                      <View className="m-col" style={{ gap: "2px", flex: 1, minWidth: 0 }}>
                        <Text
                          style={{
                            fontWeight: 600,
                            fontSize: "15px",
                            color: "#1f2329",
                            wordBreak: "break-word"
                          }}
                        >
                          {displayName}
                        </Text>
                        <Text style={{ fontSize: "12.5px", color: "#646a73" }}>
                          {[u.deptName, u.positionName].filter(Boolean).join(" · ") || "企业成员"}
                        </Text>
                        {phone && (
                          <Text
                            style={{
                              fontSize: "12px",
                              color: "#8f959e",
                              fontVariantNumeric: "tabular-nums"
                            }}
                          >
                            {phone}
                          </Text>
                        )}
                      </View>
                      {phone ? (
                        <View className="ds-soft-pill" onClick={() => ui.callPhone(phone)}>
                          <AppIcon name="phone" size={14} color="#3370ff" />
                          <Text>呼叫</Text>
                        </View>
                      ) : null}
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
