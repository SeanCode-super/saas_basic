import { useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi } from "@/services/api";

export default function DynamicRecordsPage() {
  const router = useRouter();
  const modelCode = router.params.modelCode || "";
  const [title, setTitle] = useState("动态业务台账");
  const [fields, setFields] = useState<Array<{ fieldCode: string; fieldName: string }>>([]);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    if (!modelCode) return;
    void Promise.all([
      mobileApi.dynamicMeta(modelCode).catch(() => null),
      mobileApi.dynamicPage(modelCode).catch(() => ({ records: [] }))
    ]).then(([meta, page]) => {
      if (meta?.modelName) setTitle(meta.modelName);
      if (meta?.fields) setFields(meta.fields.slice(0, 4));
      setRecords(page?.records || []);
    });
  }, [modelCode]);

  return (
    <View className="m-page">
      <MobileHeader title={title} subtitle={modelCode || "未指定模型"} showBack />
      <View className="m-container">
        {records.length === 0 ? (
          <View className="m-card m-empty"><Text>暂无业务台账记录</Text></View>
        ) : (
          records.map((rec, idx) => (
            <View key={String(rec.id ?? idx)} className="m-card m-col" style={{ gap: "4px" }}>
              {fields.map((f) => (
                <View key={f.fieldCode} className="m-row">
                  <Text className="m-subtitle">{f.fieldName}</Text>
                  <Text style={{ fontWeight: 500 }}>{String(rec[f.fieldCode] ?? "-")}</Text>
                </View>
              ))}
            </View>
          ))
        )}
      </View>
    </View>
  );
}
