import { useCallback, useEffect, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi } from "@/services/api";
import { ui } from "@/platform/bridge";

export default function DynamicRecordsPage() {
  const router = useRouter();
  const modelCode = router.params.modelCode || "";
  const [title, setTitle] = useState("动态业务台账");
  const [fields, setFields] = useState<Array<{ fieldCode: string; fieldName: string }>>([]);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    if (!modelCode) return;
    const [meta, page] = await Promise.all([
      mobileApi.dynamicMeta(modelCode).catch(() => null),
      mobileApi.dynamicPage(modelCode).catch(() => ({ records: [] }))
    ]);
    if (meta?.modelName) setTitle(meta.modelName);
    if (meta?.fields) setFields(meta.fields.slice(0, 6));
    setRecords(page?.records || []);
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
      ui.toast(err instanceof Error ? err.message : "保存失败");
    }
  };

  const handleDelete = async (id: number) => {
    const ok = await ui.confirm("删除记录", "确认删除该条业务记录吗？");
    if (!ok) return;
    await mobileApi.dynamicDelete(modelCode, id);
    ui.toast("已删除", "success");
    void refresh();
  };

  return (
    <View className="m-page">
      <MobileHeader
        title={title}
        subtitle={`${modelCode || "未指定模型"} · ${records.length} 条`}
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

        {records.length === 0 ? (
          <View className="m-card m-empty">
            <Text>暂无业务台账记录</Text>
          </View>
        ) : (
          records.map((rec, idx) => (
            <View key={String(rec.id ?? idx)} className="m-card m-col" style={{ gap: "4px" }}>
              {fields.slice(0, 4).map((f) => (
                <View key={f.fieldCode} className="m-row">
                  <Text className="m-subtitle">{f.fieldName}</Text>
                  <Text style={{ fontWeight: 500 }}>{String(rec[f.fieldCode] ?? "-")}</Text>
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
      </View>
    </View>
  );
}
