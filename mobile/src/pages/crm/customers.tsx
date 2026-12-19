import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { mobileApi, type MobileCustomer } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatIndustry, formatOwnerName } from "@/utils/dict";
import {
  getCurrentMobileUser,
  hasMobileFeature,
  hasMobilePermission,
  useMobileUser
} from "@/utils/permissions";

export default function CrmCustomersPage() {
  const user = useMobileUser();
  const canQuery = hasMobilePermission(user, "crm:customer:query");
  const canClaim = hasMobilePermission(user, "crm:customer:claim");
  const canCreate = hasMobilePermission(user, "crm:customer:create");
  const canUseAi = hasMobileFeature(user, "integration");

  const [isPool, setIsPool] = useState<number>(0);
  const [keyword, setKeyword] = useState("");
  const [list, setList] = useState<MobileCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const stateRef = useRef({ isPool, keyword });
  stateRef.current = { isPool, keyword };

  const loadData = useCallback(async (pool: number, kw: string) => {
    if (!hasMobilePermission(getCurrentMobileUser(), "crm:customer:query")) {
      setList([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await mobileApi.customers(pool, kw.trim() || undefined);
      setList(rows || []);
    } catch (err) {
      setList([]);
      setLoadError(err instanceof Error ? err.message : "加载客户列表失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canQuery) {
      setList([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    void loadData(stateRef.current.isPool, stateRef.current.keyword);
  }, [canQuery, loadData]);

  useDidShow(() => {
    if (!canQuery) {
      setList([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    void loadData(isPool, keyword);
  });

  const handleClaim = async (c: MobileCustomer) => {
    if (!canClaim) return;
    try {
      await mobileApi.claimCustomer(c.id);
      ui.toast(`已认领「${c.name}」`, "success");
      void loadData(isPool, keyword);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "认领失败");
    }
  };

  return (
    <View className="ds-tab-page">
      <View className="ds-tab-top-zone">
        <View className="ds-list-bar">
          <View className="ds-list-title-wrap">
            <Text className="ds-list-title">客户外勤</Text>
            {canQuery ? (
              <Text className="ds-list-badge is-green">
                {isPool === 0 ? `私海 ${list.length}` : `公海 ${list.length}`}
              </Text>
            ) : null}
          </View>
          {canUseAi ? (
            <Button className="ds-list-action-pill is-soft" onClick={() => nav.to("/pages/ai/index")}>
              <AppIcon name="sparkles" size={13} color="#3370ff" />
              <Text>AI 查客</Text>
            </Button>
          ) : null}
        </View>

        {canQuery ? (
          <>
            <View className="ds-tab-top-search" style={{ paddingRight: "4px" }}>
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
                onConfirm={() => void loadData(isPool, keyword)}
                placeholder="搜索客户名称、行业或电话..."
              />
              <View
                style={{
                  height: "28px",
                  padding: "0 12px",
                  borderRadius: "9999px",
                  backgroundColor: "#3370ff",
                  color: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 600,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0
                }}
                onClick={() => void loadData(isPool, keyword)}
              >
                <Text>搜索</Text>
              </View>
            </View>

            <View className="ds-underline-tabs">
              <Button
                className={`ds-underline-tab ${isPool === 0 ? "is-active" : ""}`}
                onClick={() => {
                  setIsPool(0);
                  void loadData(0, keyword);
                }}
              >
                我的私海客户
              </Button>
              <Button
                className={`ds-underline-tab ${isPool === 1 ? "is-active" : ""}`}
                onClick={() => {
                  setIsPool(1);
                  void loadData(1, keyword);
                }}
              >
                公海待认领
              </Button>
            </View>
          </>
        ) : null}
      </View>

      <View className="m-container" style={{ paddingTop: "0" }}>
        {!canQuery ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "8px", color: "#8f959e" }}>
            <AppIcon name="lock" size={28} color="#94a3b8" />
            <Text style={{ fontSize: "14px", fontWeight: 500, color: "#646a73" }}>当前账号暂无客户档案查看权限</Text>
            <Text style={{ fontSize: "12.5px", color: "#8f959e" }}>如需查看或跟进客户信息，请联系管理员开通对应权限</Text>
          </View>
        ) : loading ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>正在加载客户列表...</Text>
          </View>
        ) : loadError ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>{loadError}</Text>
            <View className="ds-soft-pill" onClick={() => void loadData(isPool, keyword)}>
              <Text>重新加载</Text>
            </View>
          </View>
        ) : list.length === 0 ? (
          <View className="m-card m-empty" style={{ color: "#8f959e" }}>
            <Text>暂无匹配客户档案</Text>
          </View>
        ) : (
          list.map((c) => {
            const showClaimBtn = isPool === 1 && canClaim;
            const showFollowBtn = isPool !== 1 && canCreate;
            const showActionRow = Boolean(c.mobile) || showClaimBtn || showFollowBtn;
            return (
              <View key={c.id} className="m-card m-col" style={{ gap: "8px" }}>
                <View className="m-row" style={{ alignItems: "flex-start" }}>
                  <Text
                    style={{
                      fontWeight: 600,
                      fontSize: "15.5px",
                      color: "#1f2329",
                      flex: 1,
                      minWidth: 0,
                      wordBreak: "break-word"
                    }}
                  >
                    {c.name}
                  </Text>
                  <Text
                    style={{
                      padding: "2px 8px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: 600,
                      flexShrink: 0,
                      backgroundColor: c.level === "A" ? "rgba(245, 74, 69, 0.1)" : "rgba(51, 112, 255, 0.09)",
                      color: c.level === "A" ? "#f54a45" : "#3370ff"
                    }}
                  >
                    {c.level || "B"}级
                  </Text>
                </View>
                <Text
                  style={{
                    fontSize: "12.5px",
                    color: "#646a73",
                    whiteSpace: "normal",
                    wordBreak: "break-word"
                  }}
                >
                  {c.industry ? formatIndustry(c.industry) : "通用行业"} · {c.mobile || "未留电话"} · {formatOwnerName(c.ownerUserName, isPool === 1)}
                </Text>
                {showActionRow ? (
                  <View
                    className="m-row"
                    style={{
                      marginTop: "2px",
                      paddingTop: "10px",
                      borderTop: "0.5px solid rgba(60, 60, 67, 0.09)",
                      justifyContent: "flex-end",
                      gap: "8px"
                    }}
                  >
                    {c.mobile && (
                      <View className="ds-ghost-pill" onClick={() => ui.callPhone(c.mobile!)}>
                        <AppIcon name="phone" size={14} color="#646a73" />
                        <Text>拨打电话</Text>
                      </View>
                    )}
                    {showClaimBtn ? (
                      <View className="ds-soft-pill" onClick={() => void handleClaim(c)}>
                        <Text>立即认领</Text>
                      </View>
                    ) : null}
                    {showFollowBtn ? (
                      <View
                        className="ds-soft-pill"
                        onClick={() => nav.to(`/pages/crm/follow-up?id=${c.id}&name=${encodeURIComponent(c.name)}`)}
                      >
                        <AppIcon name="edit" size={13} color="#3370ff" />
                        <Text>写跟进记录</Text>
                      </View>
                    ) : null}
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
