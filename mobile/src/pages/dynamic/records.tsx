import { useCallback, useEffect, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { safeDecodeURIComponent } from "@/utils/mobileFormat";

export default function DynamicRecordsPage() {
  const router = useRouter();
  const modelCode = safeDecodeURIComponent(router.params.modelCode).trim();
  const [title, setTitle] = useState("动态业务台账");
  const [fields, setFields] = useState<Array<{ fieldCode: string; fieldName: string }>>([]);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(Boolean(modelCode));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    if (!modelCode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [meta, page] = await Promise.all([
        mobileApi.dynamicMeta(modelCode),
        mobileApi.dynamicPage(modelCode)
      ]);
      if (meta?.modelName) setTitle(meta.modelName);
      if (Array.isArray(meta?.fields)) setFields(meta.fields);
      setRecords(page?.records || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载业务台账失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, [modelCode]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSave = async () => {
    if (!modelCode) return;
    try {
      await mobileApi.dynamicCreate(modelCode, form);
      ui.toast("动态记录已创建", "success");
      setCreating(false);
      setForm({});
      void refresh();
    } catch (err) {
      void Taro.showToast({
        title: err instanceof Error ? err.message : "保存失败",
        icon: "none"
      });
    }
  };

  const handleDelete = async (id: number) => {
    const ok = await ui.confirm("删除记录", "确认删除该条业务记录吗？");
    if (!ok) return;
    try {
      await mobileApi.dynamicDelete(modelCode, id);
      ui.toast("已删除", "success");
      void refresh();
    } catch (err) {
      void Taro.showToast({
        title: err instanceof Error ? err.message : "删除失败",
        icon: "none"
      });
    }
  };

  return (
    <View className="m-page m-page--inner">
      <MobileHeader
        title={title}
        subtitle={modelCode ? `${modelCode} · ${records.length} 条` : "参数无效"}
        showBack
        right={
          modelCode ? (
            <View className="m-btn m-btn-primary" onClick={() => setCreating((v) => !v)}>
              <Text>{creating ? "收起" : "新增"}</Text>
            </View>
          ) : undefined
        }
      />
      <View className="m-container">
        {!modelCode ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
            <Text>缺少模型编码参数（modelCode），请返回上一页重新进入</Text>
            <View className="m-btn m-btn-soft" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : (
          <>
            {creating && (
              <View className="m-card m-col" style={{ gap: "8px" }}>
                {fields.map((f) => (
                  <View key={f.fieldCode} className="m-col" style={{ gap: "4px" }}>
                    <Text className="m-subtitle">{f.fieldName}</Text>
                    <Input
                      className="m-input"
                      value={form[f.fieldCode] || ""}
                      onInput={(e) => setForm((prev) => ({ ...prev, [f.fieldCode]: e.detail.value }))}
                      placeholder={`请输入${f.fieldName}`}
                    />
                  </View>
                ))}
                <View className="m-btn m-btn-primary m-btn-block" onClick={() => void handleSave()}>
                  <Text>提交保存</Text>
                </View>
              </View>
            )}

            {loading && records.length === 0 ? (
              <View className="m-card m-empty">
                <Text>正在加载业务台账...</Text>
              </View>
            ) : loadError && records.length === 0 ? (
              <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
                <Text>{loadError}</Text>
                <View className="m-btn m-btn-soft" onClick={() => void refresh()}>
                  <Text>重新加载</Text>
                </View>
              </View>
            ) : (
              <>
                {loadError && (
                  <View className="m-card m-row">
                    <Text className="m-subtitle" style={{ color: "#dc2626", flex: 1, minWidth: 0 }}>
                      {loadError}
                    </Text>
                    <View className="m-btn m-btn-soft" onClick={() => void refresh()}>
                      <Text>重试</Text>
                    </View>
                  </View>
                )}
                {records.length === 0 ? (
                  <View className="m-card m-empty">
                    <Text>暂无业务台账记录</Text>
                  </View>
                ) : (
                  records.map((rec, idx) => (
                    <View key={String(rec.id ?? idx)} className="m-card m-col" style={{ gap: "6px" }}>
                      {fields.map((f) => (
                        <View key={f.fieldCode} className="m-row" style={{ alignItems: "flex-start", gap: "12px" }}>
                          <Text className="m-subtitle" style={{ flexShrink: 0, maxWidth: "40%" }}>
                            {f.fieldName}
                          </Text>
                          <Text style={{ fontWeight: 500, flex: 1, minWidth: 0, textAlign: "right", wordBreak: "break-word" }}>
                            {rec[f.fieldCode] == null || rec[f.fieldCode] === "" ? "-" : String(rec[f.fieldCode])}
                          </Text>
                        </View>
                      ))}
                      {rec.id ? (
                        <View className="m-row" style={{ justifyContent: "flex-end", marginTop: "4px" }}>
                          <View className="m-btn m-btn-danger" onClick={() => void handleDelete(Number(rec.id))}>
                            <Text>删除</Text>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  ))
                )}
              </>
            )}
          </>
        )}
      </View>
    </View>
  );
}
