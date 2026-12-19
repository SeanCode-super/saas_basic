import { useCallback, useEffect, useState } from "react";
import { Text, Textarea, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileFollowUp } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import {
  formatMobileTime,
  localizeFollowContent,
  localizeFollowType,
  safeDecodeURIComponent
} from "@/utils/mobileFormat";
import { formatUserDisplayName } from "@/utils/dict";
import { hasMobilePermission, useMobileUser } from "@/utils/permissions";

const DEFAULT_PHRASES = [
  "已电话沟通核心需求，客户意向良好",
  "已发送产品方案报价单，约定3日内回访",
  "客户正在内部评估预算，下周二二次跟进",
  "已完成现场演示，准备进入商务签约阶段"
];

export default function CrmFollowUpPage() {
  const router = useRouter();
  const user = useMobileUser();
  const canQuery = hasMobilePermission(user, "crm:customer:query");
  const canCreate = hasMobilePermission(user, "crm:customer:create");
  const parsedId = Number(router.params.id);
  const customerId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : 0;
  const customerName = safeDecodeURIComponent(router.params.name, "客户跟进");
  const [followType, setFollowType] = useState("CALL");
  const [content, setContent] = useState("");
  const [records, setRecords] = useState<MobileFollowUp[]>([]);
  const [phrases, setPhrases] = useState<string[]>(DEFAULT_PHRASES);
  const [loading, setLoading] = useState(Boolean(customerId && canQuery));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadRecords = useCallback(async () => {
    if (!customerId || !canQuery) {
      setRecords([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [rows, quick] = await Promise.all([
        mobileApi.followUps(customerId),
        canCreate ? mobileApi.crmQuickPhrases().catch(() => []) : Promise.resolve([])
      ]);
      setRecords(rows || []);
      if (Array.isArray(quick) && quick.length > 0) setPhrases(quick);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载跟进记录失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, [customerId, canQuery, canCreate]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const handleSubmit = async () => {
    if (!canCreate) return;
    if (!customerId) {
      ui.toast("客户参数无效，请返回重试");
      return;
    }
    if (!content.trim()) {
      ui.toast("请输入跟进纪要");
      return;
    }
    setSubmitting(true);
    try {
      await mobileApi.addFollowUp(customerId, followType, content.trim());
      setContent("");
      ui.toast("跟进已提交", "success");
      void loadRecords();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View className="m-page m-page--inner">
      <MobileHeader
        title={customerName}
        subtitle={!canQuery ? "暂无访问权限" : customerId ? `共 ${records.length} 条跟进记录` : "参数无效"}
        showBack
      />
      <View className="m-container">
        {!canQuery ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#8f959e" }}>
            <AppIcon name="lock" size={28} color="#94a3b8" />
            <Text style={{ fontSize: "14px", fontWeight: 500, color: "#646a73" }}>当前账号暂无客户档案查看权限</Text>
            <Text style={{ fontSize: "12.5px", color: "#8f959e" }}>如需查看或填写客户跟进记录，请联系管理员开通对应权限</Text>
            <View className="ds-soft-pill" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : !customerId ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>缺少有效的客户参数，请返回客户列表重新进入</Text>
            <View className="ds-soft-pill" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : (
          <>
            {canCreate ? (
              <View className="m-card m-col" style={{ gap: "12px" }}>
                <View className="m-seg">
                  {[
                    { k: "CALL", l: "电话沟通" },
                    { k: "WECHAT", l: "微信跟进" },
                    { k: "VISIT", l: "上门拜访" }
                  ].map((t) => (
                    <View
                      key={t.k}
                      className={`m-seg-item ${followType === t.k ? "m-seg-active" : ""}`}
                      onClick={() => setFollowType(t.k)}
                    >
                      <Text>{t.l}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {phrases.slice(0, 6).map((p) => (
                    <View
                      key={p}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "8px",
                        backgroundColor: "#f5f6f8",
                        color: "#646a73",
                        fontSize: "12px",
                        fontWeight: 500,
                        cursor: "pointer"
                      }}
                      onClick={() => setContent((prev) => (prev ? `${prev} ${p}` : p))}
                    >
                      <Text>{p.length > 14 ? `${p.slice(0, 14)}…` : p}</Text>
                    </View>
                  ))}
                </View>
                <Textarea
                  className="ds-ai-textarea"
                  style={{ height: "92px" }}
                  value={content}
                  onInput={(e) => setContent(e.detail.value)}
                  placeholder="记录沟通要点、客户意向及下一步跟进计划..."
                />
                <View
                  className="ds-btn-primary-block"
                  style={{ opacity: submitting ? 0.6 : 1 }}
                  onClick={() => {
                    if (!submitting) void handleSubmit();
                  }}
                >
                  <Text>{submitting ? "正在提交..." : "提交跟进记录"}</Text>
                </View>
              </View>
            ) : null}

            <View className="m-col" style={{ gap: "10px" }}>
              <View className="ds-section-head" style={{ marginBottom: 0, padding: "0 4px" }}>
                <View className="ds-section-title-wrap">
                  <Text className="ds-section-title">历史跟进</Text>
                  <Text className="ds-count-pill">{records.length}</Text>
                </View>
              </View>
              {loading && records.length === 0 ? (
                <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                  <Text>正在加载跟进记录...</Text>
                </View>
              ) : loadError && records.length === 0 ? (
                <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
                  <Text>{loadError}</Text>
                  <View className="ds-soft-pill" onClick={() => void loadRecords()}>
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
                      <View className="ds-soft-pill" onClick={() => void loadRecords()}>
                        <Text>重试</Text>
                      </View>
                    </View>
                  )}
                  {records.length === 0 ? (
                    <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                      <Text>暂无历史跟进记录</Text>
                    </View>
                  ) : (
                    <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
                      {records.map((r, idx) => (
                        <View
                          key={`fu-${r.id}-${idx}`}
                          className="m-col"
                          style={{
                            gap: "7px",
                            padding: "13px 16px",
                            borderBottom: idx === records.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
                          }}
                        >
                          <View className="m-row" style={{ flexWrap: "wrap", rowGap: "4px" }}>
                            <Text
                              style={{
                                padding: "2px 8px",
                                borderRadius: "999px",
                                backgroundColor: "rgba(51, 112, 255, 0.09)",
                                color: "#3370ff",
                                fontSize: "11px",
                                fontWeight: 600
                              }}
                            >
                              {localizeFollowType(r.followType)}
                            </Text>
                            <Text
                              style={{
                                fontSize: "12px",
                                color: "#8f959e",
                                flex: 1,
                                minWidth: 0,
                                textAlign: "right",
                                fontVariantNumeric: "tabular-nums"
                              }}
                            >
                              {formatUserDisplayName(r.contactUserName, "系统")} · {formatMobileTime(r.createdAt)}
                            </Text>
                          </View>
                          <Text
                            style={{
                              fontSize: "14px",
                              color: "#1f2329",
                              lineHeight: 1.55,
                              wordBreak: "break-word"
                            }}
                          >
                            {localizeFollowContent(r.content)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}
            </View>
          </>
        )}
      </View>
    </View>
  );
}
