import { useCallback, useEffect, useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileSheet } from "@/components/ui/MobileSheet";
import { mobileApi, type MobileContactUser } from "@/services/api";
import { ui } from "@/platform/bridge";
import { getCurrentMobileUser, hasMobilePermission, useMobileUser } from "@/utils/permissions";

export default function ContactPage() {
  const user = useMobileUser();
  const canQuery = hasMobilePermission(user, "iam:user:query");
  const [users, setUsers] = useState<MobileContactUser[]>([]);
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(canQuery);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<MobileContactUser | null>(null);

  const loadContacts = useCallback(async () => {
    if (!hasMobilePermission(getCurrentMobileUser(), "iam:user:query")) {
      setUsers([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const list = await mobileApi.contacts();
      const seen = new Set<string>();
      const unique = (list || []).filter((item) => {
        const dedupeKey = item.id != null ? `id:${item.id}` : `u:${item.username || ""}`;
        if (seen.has(dedupeKey)) return false;
        seen.add(dedupeKey);
        return true;
      });
      setUsers(unique);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载企业通讯录失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canQuery) {
      setUsers([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    void loadContacts();
  }, [canQuery, loadContacts]);

  useDidShow(() => {
    if (!canQuery) {
      setUsers([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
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

  const copyText = (val: string, label: string) => {
    void Taro.setClipboardData({ data: val })
      .then(() => ui.toast(`已复制${label}`, "success"))
      .catch(() => ui.toast("复制失败"));
  };

  const selectedPhone = selectedUser ? selectedUser.mobile || selectedUser.phone || "" : "";
  const selectedName = selectedUser ? selectedUser.nickname || selectedUser.username : "";

  return (
    <View className="ds-tab-page">
      <View className="ds-tab-top-zone">
        <View className="ds-list-bar">
          <View className="ds-list-title-wrap">
            <Text className="ds-list-title">通讯录</Text>
            {canQuery ? <Text className="ds-list-badge is-gray">{filtered.length} 人</Text> : null}
          </View>
          {canQuery ? (
            <View className="ds-feishu-icon-btn" onClick={() => void loadContacts()}>
              <AppIcon name="building" size={15} color="#1f2329" />
            </View>
          ) : null}
        </View>
        {canQuery ? (
          <View className="ds-tab-top-search">
            <AppIcon name="search" size={15} color="#8f959e" />
            <Input
              style={{
                flex: 1,
                minWidth: 0,
                height: "32px",
                fontSize: "13.5px",
                color: "#1f2329",
                backgroundColor: "transparent",
                border: "none"
              }}
              value={keyword}
              onInput={(e) => setKeyword(e.detail.value)}
              placeholder="搜索姓名、部门或手机号..."
            />
          </View>
        ) : null}
      </View>
      <View className="m-container" style={{ paddingTop: "0" }}>
        {!canQuery ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "8px", color: "#8f959e" }}>
            <AppIcon name="lock" size={28} color="#94a3b8" />
            <Text style={{ fontSize: "14px", fontWeight: 500, color: "#646a73" }}>当前账号暂无通讯录查看权限</Text>
            <Text style={{ fontSize: "12.5px", color: "#8f959e" }}>如需查询企业成员联系方式，请联系管理员开通对应权限</Text>
          </View>
        ) : loading && users.length === 0 ? (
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
                      key={`contact-${u.id}-${idx}`}
                      className="m-row ds-card-clickable"
                      style={{
                        padding: "13px 16px",
                        gap: "12px",
                        borderBottom: idx === filtered.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
                      }}
                      onClick={() => setSelectedUser(u)}
                    >
                      <View className={`ds-avatar-pastel av-${idx % 4}`}>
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
                        <View
                          className="ds-soft-pill"
                          onClick={(e) => {
                            e.stopPropagation();
                            ui.callPhone(phone);
                          }}
                        >
                          <AppIcon name="phone" size={14} color="#3370ff" />
                          <Text>呼叫</Text>
                        </View>
                      ) : (
                        <AppIcon name="chevron-right" size={15} color="#c7c7cc" />
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </View>

      {/* 成员名片详情抽屉 */}
      <MobileSheet
        visible={Boolean(selectedUser)}
        title="成员名片"
        cancelText="关闭"
        onClose={() => setSelectedUser(null)}
        footer={
          selectedPhone ? (
            <View className="ds-sheet-action-row">
              <View className="ds-sheet-btn is-ghost" onClick={() => copyText(selectedPhone, "手机号")}>
                <Text>复制号码</Text>
              </View>
              <View className="ds-sheet-btn is-primary" onClick={() => ui.callPhone(selectedPhone)}>
                <AppIcon name="phone" size={15} color="#ffffff" />
                <Text>拨打电话</Text>
              </View>
            </View>
          ) : undefined
        }
      >
        {selectedUser ? (
          <>
            <View className="ds-detail-summary">
              <View className="m-row" style={{ justifyContent: "flex-start", gap: "12px" }}>
                <View className="ds-feishu-avatar" style={{ width: "48px", height: "48px", fontSize: "18px" }}>
                  <Text>{(selectedName || "成").slice(0, 1).toUpperCase()}</Text>
                </View>
                <View className="m-col" style={{ gap: "2px", flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: "17px", fontWeight: 700, color: "#1f2329" }}>{selectedName}</Text>
                  <Text style={{ fontSize: "12.5px", color: "#646a73" }}>
                    {[selectedUser.deptName, selectedUser.positionName].filter(Boolean).join(" · ") || "企业成员"}
                  </Text>
                </View>
              </View>
            </View>
            <View className="ds-form-section">
              <View className="ds-form-group">
                <View className="ds-form-row">
                  <Text className="ds-form-label">登录账号</Text>
                  <Text className="ds-detail-val">{selectedUser.username || "-"}</Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">所属部门</Text>
                  <Text className="ds-detail-val">{selectedUser.deptName || "企业组织"}</Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">岗位职务</Text>
                  <Text className="ds-detail-val">{selectedUser.positionName || "企业成员"}</Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">手机号码</Text>
                  <Text className="ds-detail-val">{selectedPhone || "未登记"}</Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">工作邮箱</Text>
                  <Text className="ds-detail-val">{selectedUser.email || "未登记"}</Text>
                </View>
              </View>
            </View>
          </>
        ) : null}
      </MobileSheet>
    </View>
  );
}
