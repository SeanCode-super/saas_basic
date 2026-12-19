import { useCallback, useEffect, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { MobileFormGroup, MobileFormRow } from "@/components/ui/MobileFormGroup";
import { mobileApi } from "@/services/api";
import { nav, ui } from "@/platform/bridge";
import { safeDecodeURIComponent } from "@/utils/mobileFormat";
import { hasMobileAnyPermission, useMobileUser } from "@/utils/permissions";

export default function DynamicRecordsPage() {
  const router = useRouter();
  const user = useMobileUser();
  const modelCode = safeDecodeURIComponent(router.params.modelCode).trim();
  const canQuery =
    Boolean(modelCode) &&
    hasMobileAnyPermission(user, [`dynamic:${modelCode}:query`, "codegen:project:query"]);
  const canWrite =
    Boolean(modelCode) &&
    hasMobileAnyPermission(user, [`dynamic:${modelCode}:write`, "codegen:project:write"]);
  const [title, setTitle] = useState("动态业务台账");
  const [fields, setFields] = useState<Array<{ fieldCode: string; fieldName: string }>>([]);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(Boolean(modelCode && canQuery));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    if (!modelCode || !canQuery) {
      setRecords([]);
      setLoadError(null);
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
  }, [modelCode, canQuery]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSave = async () => {
    if (!modelCode || !canWrite) return;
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
    if (!modelCode || !canWrite) return;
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
        subtitle={!modelCode ? "参数无效" : !canQuery ? "暂无访问权限" : `${modelCode} · ${records.length} 条`}
        showBack
        right={
          modelCode && canQuery && canWrite ? (
            <View className="ds-nav-right" onClick={() => setCreating((v) => !v)}>
              <AppIcon name={creating ? "close" : "plus"} size={15} color="#3370ff" />
              <Text>{creating ? "收起" : "新增"}</Text>
            </View>
          ) : undefined
        }
      />
      <View className="m-container">
        {!modelCode ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
            <Text>缺少模型编码参数（modelCode），请返回上一页重新进入</Text>
            <View className="ds-soft-pill" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : !canQuery ? (
          <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#8f959e" }}>
            <AppIcon name="lock" size={28} color="#94a3b8" />
            <Text style={{ fontSize: "14px", fontWeight: 500, color: "#646a73" }}>当前账号暂无该业务台账查看权限</Text>
            <Text style={{ fontSize: "12.5px", color: "#8f959e" }}>如需查看或管理该模型记录，请联系管理员开通对应权限</Text>
            <View className="ds-soft-pill" onClick={() => nav.back()}>
              <Text>返回上一页</Text>
            </View>
          </View>
        ) : (
          <>
            {creating && canWrite && (
              <View className="m-col" style={{ gap: "4px" }}>
                <MobileFormGroup title="新增业务记录">
                  {fields.map((f) => (
                    <MobileFormRow key={f.fieldCode} label={f.fieldName}>
                      <Input
                        className="ds-form-input"
                        value={form[f.fieldCode] || ""}
                        onInput={(e) => setForm((prev) => ({ ...prev, [f.fieldCode]: e.detail.value }))}
                        placeholder={`请输入${f.fieldName}`}
                      />
                    </MobileFormRow>
                  ))}
                </MobileFormGroup>
                <View className="ds-btn-primary-block" onClick={() => void handleSave()}>
                  <Text>提交保存</Text>
                </View>
              </View>
            )}

            {loading && records.length === 0 ? (
              <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                <Text>正在加载业务台账...</Text>
              </View>
            ) : loadError && records.length === 0 ? (
              <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
                <Text>{loadError}</Text>
                <View className="ds-soft-pill" onClick={() => void refresh()}>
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
                    <View className="ds-soft-pill" onClick={() => void refresh()}>
                      <Text>重试</Text>
                    </View>
                  </View>
                )}
                {records.length === 0 ? (
                  <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                    <Text>暂无业务台账记录</Text>
                  </View>
                ) : (
                  records.map((rec, idx) => (
                    <View key={String(rec.id ?? idx)} className="m-card" style={{ padding: "4px 16px" }}>
                      {fields.map((f, fieldIdx) => (
                        <View
                          key={f.fieldCode}
                          className="m-row"
                          style={{
                            alignItems: "flex-start",
                            gap: "12px",
                            padding: "10px 0",
                            borderBottom:
                              fieldIdx === fields.length - 1 && !(rec.id && canWrite)
                                ? "none"
                                : "0.5px solid rgba(60, 60, 67, 0.09)"
                          }}
                        >
                          <Text style={{ fontSize: "13px", color: "#8f959e", flexShrink: 0, maxWidth: "40%" }}>
                            {f.fieldName}
                          </Text>
                          <Text
                            style={{
                              fontSize: "14px",
                              fontWeight: 500,
                              color: "#1f2329",
                              flex: 1,
                              minWidth: 0,
                              textAlign: "right",
                              wordBreak: "break-word"
                            }}
                          >
                            {rec[f.fieldCode] == null || rec[f.fieldCode] === "" ? "-" : String(rec[f.fieldCode])}
                          </Text>
                        </View>
                      ))}
                      {rec.id && canWrite ? (
                        <View className="m-row" style={{ justifyContent: "flex-end", padding: "10px 0" }}>
                          <View
                            style={{
                              height: "30px",
                              padding: "0 12px",
                              borderRadius: "8px",
                              backgroundColor: "rgba(245, 74, 69, 0.09)",
                              color: "#f54a45",
                              fontSize: "12.5px",
                              fontWeight: 600,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center"
                            }}
                            onClick={() => void handleDelete(Number(rec.id))}
                          >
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
