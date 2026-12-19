import { useCallback, useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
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
        <Input
          className="m-input"
          value={keyword}
          onInput={(e) => setKeyword(e.detail.value)}
          placeholder="搜索姓名、部门或手机号..."
        />
        {loading && users.length === 0 ? (
          <View className="m-card m-empty">
            <Text>正在加载通讯录...</Text>
          </View>
        ) : loadError && users.length === 0 ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>{loadError}</Text>
            <View className="m-btn m-btn-soft" onClick={() => void loadContacts()}>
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
                <View className="m-btn m-btn-soft" onClick={() => void loadContacts()}>
                  <Text>重试</Text>
                </View>
              </View>
            )}
            {filtered.length === 0 ? (
              <View className="m-card m-empty"><Text>未找到匹配的组织成员</Text></View>
            ) : (
              filtered.map((u) => {
                const phone = u.mobile || u.phone || "";
                return (
                  <View key={u.id} className="m-card m-row">
                    <View className="m-col" style={{ gap: "2px", flex: 1, minWidth: 0 }}>
                      <Text style={{ fontWeight: 600, fontSize: "15px", wordBreak: "break-word" }}>
                        {u.nickname || u.username}
                      </Text>
                      <Text className="m-subtitle">
                        {[u.deptName, u.positionName].filter(Boolean).join(" · ") || "企业成员"}
                      </Text>
                      {phone && <Text className="m-subtitle">{phone}</Text>}
                    </View>
                    {phone ? (
                      <View className="m-btn m-btn-soft" onClick={() => ui.callPhone(phone)}>
                        <Text>呼叫</Text>
                      </View>
                    ) : null}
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
