import { useCallback, useEffect, useState } from "react";
import { Text, Textarea, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileFollowUp } from "@/services/api";
import { ui } from "@/platform/bridge";

export default function CrmFollowUpPage() {
  const router = useRouter();
  const customerId = Number(router.params.id || 0);
  const customerName = router.params.name ? decodeURIComponent(router.params.name) : "客户跟进";
  const [followType, setFollowType] = useState("CALL");
  const [content, setContent] = useState("");
  const [records, setRecords] = useState<MobileFollowUp[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadRecords = useCallback(async () => {
    if (!customerId) return;
    const rows = await mobileApi.followUps(customerId).catch(() => []);
    setRecords(rows || []);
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
      <MobileHeader title={customerName} subtitle="客户跟进时间线" showBack />
      <View className="m-container">
        <View className="m-card m-col" style={{ gap: "10px" }}>
          <View style={{ display: "flex", gap: "8px" }}>
            {[
              { k: "CALL", l: "电话" },
              { k: "WECHAT", l: "微信" },
              { k: "VISIT", l: "拜访" }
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
          <Textarea
            className="m-textarea"
            value={content}
            onInput={(e) => setContent(e.detail.value)}
            placeholder="记录沟通要点、客户意向及下一步跟进计划..."
          />
          <View className="m-btn m-btn-primary m-btn-block" onClick={() => { if (!submitting) void handleSubmit(); }}>
            <Text>{submitting ? "正在提交..." : "提交跟进记录"}</Text>
          </View>
        </View>

        <View className="m-col" style={{ gap: "10px" }}>
          {records.length === 0 ? (
            <View className="m-card m-empty"><Text>暂无历史跟进记录</Text></View>
          ) : (
            records.map((r) => (
              <View key={r.id} className="m-card m-col" style={{ gap: "6px" }}>
                <View className="m-row">
                  <Text className="m-tag m-tag-brand">{r.followType}</Text>
                  <Text className="m-subtitle">{r.contactUserName || "-"} · {(r.createdAt || "").slice(0, 16)}</Text>
                </View>
                <Text>{r.content}</Text>
              </View>
            ))
          )}
        </View>
      </View>
    </View>
  );
}
