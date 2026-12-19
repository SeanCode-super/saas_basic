import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileSheet } from "@/components/ui/MobileSheet";
import { mobileApi, type MobileCustomer, type MobileFollowUp } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { formatIndustry, formatOwnerName, formatUserDisplayName } from "@/utils/dict";
import { formatMobileTime, localizeFollowContent, localizeFollowType } from "@/utils/mobileFormat";
import {
  getCurrentMobileUser,
  hasMobileFeature,
  hasMobilePermission,
  useMobileUser
} from "@/utils/permissions";

const CUSTOMER_SOURCE_LABELS: Record<string, string> = {
  MANUAL: "人工录入",
  ONLINE: "线上咨询",
  REFERRAL: "客户转介",
  EXHIBITION: "展会活动",
  PHONE: "电话来访",
  WECHAT: "微信获客",
  DOUYIN: "抖音推广",
  QR_POSTER: "扫码海报",
  QR_POSTER_LEAD: "扫码获客",
  LEAD_GATEWAY: "线索网关",
  CHANNEL: "渠道报备",
  IMPORT: "批量导入",
  CLUE_CONVERT: "线索转化",
  UNKNOWN: "未分类"
};

function localizeSource(source?: string): string {
  if (!source) return "未填写";
  const key = source.trim().toUpperCase();
  return CUSTOMER_SOURCE_LABELS[key] || source;
}

export default function CrmCustomersPage() {
  const user = useMobileUser();
  const canQuery = hasMobilePermission(user, "crm:customer:query");
  const canClaim = hasMobilePermission(user, "crm:customer:claim");
  const canCreate = hasMobilePermission(user, "crm:customer:create");
  const canReturn = hasMobilePermission(user, "crm:customer:return");
  const canUseAi = hasMobileFeature(user, "integration");

  const [isPool, setIsPool] = useState<number>(0);
  const [keyword, setKeyword] = useState("");
  const [list, setList] = useState<MobileCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const stateRef = useRef({ isPool, keyword });
  stateRef.current = { isPool, keyword };

  // 客户详情抽屉
  const [selectedCustomer, setSelectedCustomer] = useState<MobileCustomer | null>(null);
  const [followUps, setFollowUps] = useState<MobileFollowUp[]>([]);
  const [followLoading, setFollowLoading] = useState(false);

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

  const openCustomerDetail = async (c: MobileCustomer) => {
    setSelectedCustomer(c);
    setFollowUps([]);
    setFollowLoading(true);
    try {
      const rows = await mobileApi.followUps(c.id);
      setFollowUps(rows || []);
    } catch {
      setFollowUps([]);
    } finally {
      setFollowLoading(false);
    }
  };

  const handleClaim = async (c: MobileCustomer) => {
    if (!canClaim) return;
    try {
      await mobileApi.claimCustomer(c.id);
      ui.toast(`已认领「${c.name}」`, "success");
      setSelectedCustomer(null);
      void loadData(isPool, keyword);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "认领失败");
    }
  };

  const handleReturnToPool = async (c: MobileCustomer) => {
    if (!canReturn) return;
    const ok = await ui.confirm("退回客户公海", `确定将「${c.name}」退回公海待认领池吗？`);
    if (!ok) return;
    try {
      await mobileApi.returnCustomerToPool(c.id, "移动端释放回公海");
      ui.toast("已退回公海", "success");
      setSelectedCustomer(null);
      void loadData(isPool, keyword);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "退回公海失败");
    }
  };

  const openFollowUpPage = (c: MobileCustomer) => {
    setSelectedCustomer(null);
    nav.to(`/pages/crm/follow-up?id=${c.id}&name=${encodeURIComponent(c.name)}`);
  };

  const selectedIsPool = selectedCustomer ? (selectedCustomer.isPool ?? isPool) === 1 : false;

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
          list.map((c, idx) => {
            const showClaimBtn = isPool === 1 && canClaim;
            const showFollowBtn = isPool !== 1 && canCreate;
            const showActionRow = Boolean(c.mobile) || showClaimBtn || showFollowBtn;
            return (
              <View
                key={`cust-${c.id}-${idx}`}
                className="m-card m-col ds-card-clickable"
                style={{ gap: "8px" }}
                onClick={() => void openCustomerDetail(c)}
              >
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
                  <View style={{ display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                    <Text
                      style={{
                        padding: "2px 8px",
                        borderRadius: "999px",
                        fontSize: "11px",
                        fontWeight: 600,
                        backgroundColor: c.level === "A" ? "rgba(245, 74, 69, 0.1)" : "rgba(51, 112, 255, 0.09)",
                        color: c.level === "A" ? "#f54a45" : "#3370ff"
                      }}
                    >
                      {c.level || "B"}级
                    </Text>
                    <AppIcon name="chevron-right" size={14} color="#c7c7cc" />
                  </View>
                </View>
                <Text
                  style={{
                    fontSize: "12.5px",
                    color: "#646a73",
                    whiteSpace: "normal",
                    wordBreak: "break-word"
                  }}
                >
                  {c.industry ? formatIndustry(c.industry) : "通用行业"} · {c.mobile || "未留电话"} ·{" "}
                  {formatOwnerName(c.ownerUserName, isPool === 1)}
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
                    onClick={(e) => e.stopPropagation()}
                  >
                    {c.mobile && (
                      <View
                        className="ds-ghost-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          ui.callPhone(c.mobile!);
                        }}
                      >
                        <AppIcon name="phone" size={14} color="#646a73" />
                        <Text>拨打电话</Text>
                      </View>
                    )}
                    {showClaimBtn ? (
                      <View
                        className="ds-soft-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleClaim(c);
                        }}
                      >
                        <Text>立即认领</Text>
                      </View>
                    ) : null}
                    {showFollowBtn ? (
                      <View
                        className="ds-soft-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          openFollowUpPage(c);
                        }}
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

      {/* 客户档案详情抽屉 */}
      <MobileSheet
        visible={Boolean(selectedCustomer)}
        title="客户档案详情"
        cancelText="关闭"
        onClose={() => setSelectedCustomer(null)}
        footer={
          selectedCustomer ? (
            selectedIsPool ? (
              canClaim ? (
                <View className="ds-sheet-action-row">
                  <View className="ds-sheet-btn is-primary" onClick={() => void handleClaim(selectedCustomer)}>
                    <Text>立即认领客户</Text>
                  </View>
                </View>
              ) : undefined
            ) : (
              <View className="ds-sheet-action-row">
                {selectedCustomer.mobile ? (
                  <View
                    className="ds-sheet-btn is-ghost"
                    style={{ flex: "0 0 auto", padding: "0 14px" }}
                    onClick={() => ui.callPhone(selectedCustomer.mobile!)}
                  >
                    <AppIcon name="phone" size={15} color="#1f2329" />
                    <Text>致电</Text>
                  </View>
                ) : null}
                {canReturn ? (
                  <View
                    className="ds-sheet-btn is-danger-soft"
                    style={{ flex: "0 0 auto", padding: "0 14px" }}
                    onClick={() => void handleReturnToPool(selectedCustomer)}
                  >
                    <Text>退公海</Text>
                  </View>
                ) : null}
                {canCreate ? (
                  <View className="ds-sheet-btn is-primary" onClick={() => openFollowUpPage(selectedCustomer)}>
                    <AppIcon name="edit" size={15} color="#ffffff" />
                    <Text>写跟进记录</Text>
                  </View>
                ) : null}
              </View>
            )
          ) : undefined
        }
      >
        {selectedCustomer ? (
          <>
            <View className="ds-detail-summary">
              <View className="m-row" style={{ alignItems: "flex-start", marginBottom: "6px" }}>
                <Text style={{ fontSize: "18px", fontWeight: 700, color: "#1f2329", flex: 1, minWidth: 0 }}>
                  {selectedCustomer.name}
                </Text>
                <Text
                  style={{
                    padding: "2px 9px",
                    borderRadius: "999px",
                    fontSize: "11.5px",
                    fontWeight: 600,
                    backgroundColor:
                      selectedCustomer.level === "A" ? "rgba(245, 74, 69, 0.1)" : "rgba(51, 112, 255, 0.09)",
                    color: selectedCustomer.level === "A" ? "#f54a45" : "#3370ff"
                  }}
                >
                  {selectedCustomer.level || "B"}级客户
                </Text>
              </View>
              <Text style={{ fontSize: "12.5px", color: "#646a73", display: "block" }}>
                {selectedCustomer.customerCode ? `编号：${selectedCustomer.customerCode} · ` : ""}
                {selectedIsPool ? "公海待认领" : "私海跟进中"}
              </Text>
            </View>

            <View className="ds-form-section">
              <View className="ds-form-section-head">
                <Text className="ds-form-section-title">基础档案</Text>
              </View>
              <View className="ds-form-group">
                <View className="ds-form-row">
                  <Text className="ds-form-label">所属行业</Text>
                  <Text className="ds-detail-val">
                    {selectedCustomer.industry ? formatIndustry(selectedCustomer.industry) : "通用行业"}
                  </Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">客户来源</Text>
                  <Text className="ds-detail-val">{localizeSource(selectedCustomer.source)}</Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">负责人</Text>
                  <Text className="ds-detail-val">
                    {formatOwnerName(selectedCustomer.ownerUserName, selectedIsPool)}
                  </Text>
                </View>
                <View className="ds-form-row">
                  <Text className="ds-form-label">联系电话</Text>
                  <Text className="ds-detail-val">{selectedCustomer.mobile || selectedCustomer.telephone || "未留电话"}</Text>
                </View>
                {selectedCustomer.email ? (
                  <View className="ds-form-row">
                    <Text className="ds-form-label">电子邮箱</Text>
                    <Text className="ds-detail-val">{selectedCustomer.email}</Text>
                  </View>
                ) : null}
                {selectedCustomer.address ? (
                  <View className="ds-form-row">
                    <Text className="ds-form-label">联系地址</Text>
                    <Text className="ds-detail-val">{selectedCustomer.address}</Text>
                  </View>
                ) : null}
                {selectedCustomer.lastContactTime ? (
                  <View className="ds-form-row">
                    <Text className="ds-form-label">最近联系</Text>
                    <Text className="ds-detail-val">{formatMobileTime(selectedCustomer.lastContactTime)}</Text>
                  </View>
                ) : null}
                {selectedCustomer.nextContactTime ? (
                  <View className="ds-form-row">
                    <Text className="ds-form-label">下次跟进</Text>
                    <Text className="ds-detail-val">{formatMobileTime(selectedCustomer.nextContactTime)}</Text>
                  </View>
                ) : null}
                {selectedCustomer.remark ? (
                  <View className="ds-form-row">
                    <Text className="ds-form-label">客户备注</Text>
                    <Text className="ds-detail-val">{selectedCustomer.remark}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View className="ds-form-section">
              <View className="ds-form-section-head">
                <Text className="ds-form-section-title">跟进时间轴</Text>
                <Text className="ds-form-section-hint">{followUps.length} 条记录</Text>
              </View>
              {followLoading ? (
                <View className="m-card m-empty" style={{ padding: "20px 12px", color: "#8f959e" }}>
                  <Text>正在加载跟进记录...</Text>
                </View>
              ) : followUps.length === 0 ? (
                <View className="m-card m-empty" style={{ padding: "20px 12px", color: "#8f959e" }}>
                  <Text>暂无历史跟进记录</Text>
                </View>
              ) : (
                <View className="ds-timeline">
                  {followUps.map((f, idx) => (
                    <View key={`fu-${f.id}-${idx}`} className="ds-timeline-item">
                      <View className="ds-timeline-dot-col">
                        <View className="ds-timeline-dot" />
                      </View>
                      <View className="ds-timeline-body">
                        <View className="m-row">
                          <Text className="m-tag m-tag-brand">{localizeFollowType(f.followType)}</Text>
                          <Text style={{ fontSize: "11.5px", color: "#8f959e", fontVariantNumeric: "tabular-nums" }}>
                            {formatMobileTime(f.createdAt)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: "13.5px", color: "#1f2329", lineHeight: 1.5, marginTop: "2px" }}>
                          {localizeFollowContent(f.content)}
                        </Text>
                        {f.contactUserName ? (
                          <Text style={{ fontSize: "12px", color: "#8f959e" }}>
                            跟进人：{formatUserDisplayName(f.contactUserName, "系统")}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </>
        ) : null}
      </MobileSheet>
    </View>
  );
}
