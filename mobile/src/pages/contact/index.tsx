import { useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileContactUser } from "@/services/api";
import { ui } from "@/platform/bridge";

export default function ContactPage() {
  const [users, setUsers] = useState<MobileContactUser[]>([]);
  const [keyword, setKeyword] = useState("");

  useDidShow(() => {
    void mobileApi.contacts().then((list) => setUsers(list || [])).catch(() => setUsers([]));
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
        {filtered.length === 0 ? (
          <View className="m-card m-empty"><Text>未找到匹配的组织成员</Text></View>
        ) : (
          filtered.map((u) => {
            const phone = u.mobile || u.phone || "";
            return (
              <View key={u.id} className="m-card m-row">
                <View className="m-col" style={{ gap: "2px" }}>
                  <Text style={{ fontWeight: 600, fontSize: "15px" }}>{u.nickname || u.username}</Text>
                  <Text className="m-subtitle">
                    {u.deptName || "企业成员"} {u.positionName ? `· ${u.positionName}` : ""}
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
      </View>
    </View>
  );
}
