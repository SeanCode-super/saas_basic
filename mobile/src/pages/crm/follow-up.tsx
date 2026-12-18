import { useCallback, useEffect, useState } from "react";
import { Text, Textarea, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileFollowUp } from "@/services/api";
import { ui } from "@/platform/bridge";

const DEFAULT_PHRASES = [
  "已电话沟通核心需求，客户意向良好",
  "已发送产品方案报价单，约定3日内回访",
  "客户正在内部评估预算，下周二二次跟进",
  "已完成现场演示，准备进入商务签约阶段"
];

const FOLLOW_TYPE_LABELS: Record<string, string> = {
  CALL: "电话沟通",
  PHONE: "电话沟通",
  WECHAT: "微信跟进",
  VISIT: "上门拜访",
  EMAIL: "邮件联系",
  MEETING: "会议面谈",
  SMS: "短信跟进",
  OTHER: "其他跟进"
};

function localizeFollowType(followType?: string): string {
  const key = (followType || "").toUpperCase();
  return FOLLOW_TYPE_LABELS[key] || followType || "跟进记录";
}

export default function CrmFollowUpPage() {
  const router = useRouter();
  const customerId = Number(router.params.id || 0);
  const customerName = router.params.name ? decodeURIComponent(router.params.name) : "客户跟进";
  const [followType, setFollowType] = useState("CALL");
  const [content, setContent] = useState("");
  const [records, setRecords] = useState<MobileFollowUp[]>([]);
  const [phrases, setPhrases] = useState<string[]>(DEFAULT_PHRASES);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadRecords = useCallback(async () => {
    if (!customerId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [rows, quick] = await Promise.all([
        mobileApi.followUps(customerId),
        mobileApi.crmQuickPhrases().catch(() => [])
      ]);
      setRecords(rows || []);
      if (Array.isArray(quick) && quick.length > 0) setPhrases(quick);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载跟进记录失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const handleSubmit = async () => {
    if (!content.trim() || !customerId) {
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
    <View className="m-page">
      <MobileHeader title={customerName} subtitle={`共 ${records.length} 条跟进记录`} showBack />
      <View className="m-container">
        <View className="m-card m-col" style={{ gap: "10px" }}>
          <View style={{ display: "flex", gap: "8px" }}>
            {[
              { k: "CALL", l: "电话沟通" },
              { k: "WECHAT", l: "微信跟进" },
              { k: "VISIT", l: "上门拜访" }
            ].map((t) => (
              <View
                key={t.k}
                className={`m-btn ${followType === t.k ? "m-btn-primary" : "m-btn-outline"}`}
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
                className="m-btn m-btn-soft"
                onClick={() => setContent((prev) => (prev ? `${prev} ${p}` : p))}
              >
                <Text>{p.length > 14 ? `${p.slice(0, 14)}…` : p}</Text>
              </View>
            ))}
          </View>
          <Textarea
            className="m-textarea"
            value={content}
            onInput={(e) => setContent(e.detail.value)}
            placeholder="记录沟通要点、客户意向及下一步跟进计划..."
          />
          <View
            className="m-btn m-btn-primary m-btn-block"
            onClick={() => {
              if (!submitting) void handleSubmit();
            }}
          >
            <Text>{submitting ? "正在提交..." : "提交跟进记录"}</Text>
          </View>
        </View>

        <View className="m-col" style={{ gap: "10px" }}>
          {loading && records.length === 0 ? (
            <View className="m-card m-empty">
              <Text>正在加载跟进记录...</Text>
            </View>
          ) : loadError && records.length === 0 ? (
            <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
              <Text>{loadError}</Text>
              <View className="m-btn m-btn-soft" onClick={() => void loadRecords()}>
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
                  <View className="m-btn m-btn-soft" onClick={() => void loadRecords()}>
                    <Text>重试</Text>
                  </View>
                </View>
              )}
              {records.length === 0 ? (
                <View className="m-card m-empty">
                  <Text>暂无历史跟进记录</Text>
                </View>
              ) : (
                records.map((r) => (
                  <View key={r.id} className="m-card m-col" style={{ gap: "6px" }}>
                    <View className="m-row">
                      <Text className="m-tag m-tag-brand">{localizeFollowType(r.followType)}</Text>
                      <Text className="m-subtitle">
                        {r.contactUserName || "-"} · {(r.createdAt || "").slice(0, 16)}
                      </Text>
                    </View>
                    <Text>{r.content}</Text>
                  </View>
                ))
              )}
            </>
          )}
        </View>
      </View>
    </View>
  );
}
