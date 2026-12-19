import { useCallback, useEffect, useState } from "react";
import { Input, Text, Textarea, View } from "@tarojs/components";
import { MobileHeader } from "@/components/MobileHeader";
import { MobileFormGroup, MobileFormRow } from "@/components/ui/MobileFormGroup";
import { mobileApi, type MobileWorkflowDefinition } from "@/services/api";
import { nav, ui } from "@/platform/bridge";

function getDefinitionLabel(d: MobileWorkflowDefinition): string {
  return d.processName || d.name || d.processCode || d.code || `流程 #${d.id}`;
}

export default function WorkflowApplyPage() {
  const [defs, setDefs] = useState<MobileWorkflowDefinition[]>([]);
  const [selectedDefId, setSelectedDefId] = useState<number>(0);
  const [loadingDefs, setLoadingDefs] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadDefinitions = useCallback(async () => {
    setLoadingDefs(true);
    setLoadError(null);
    try {
      const list = await mobileApi.definitions();
      const rows = Array.isArray(list) ? list : [];
      setDefs(rows);
      setSelectedDefId((prev) =>
        rows.some((d) => d.id === prev) ? prev : rows.length > 0 ? rows[0].id : 0
      );
    } catch (err) {
      setDefs([]);
      setSelectedDefId(0);
      setLoadError(err instanceof Error ? err.message : "加载流程模板失败，请稍后重试");
    } finally {
      setLoadingDefs(false);
    }
  }, []);

  useEffect(() => {
    void loadDefinitions();
  }, [loadDefinitions]);

  const handleSubmit = async () => {
    if (!selectedDefId || !defs.some((d) => d.id === selectedDefId)) {
      ui.toast("请先选择有效的流程模板");
      return;
    }
    if (!title.trim()) {
      ui.toast("请输入申请标题");
      return;
    }
    setSubmitting(true);
    try {
      await mobileApi.startWorkflow(
        selectedDefId,
        title.trim(),
        JSON.stringify({ reason: reason.trim(), source: "mobile-taro" })
      );
      ui.toast("审批申请已提交", "success");
      nav.back();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View className="m-page m-page--inner">
      <MobileHeader title="发起流程审批" showBack />
      <View className="m-container" style={{ gap: "4px" }}>
        <MobileFormGroup
          title="选择流程模板"
          hint={defs.length > 0 ? `${defs.length} 个可用` : undefined}
        >
          {loadingDefs ? (
            <View className="m-empty" style={{ padding: "22px 16px", color: "#8f959e" }}>
              <Text>正在加载流程模板...</Text>
            </View>
          ) : loadError ? (
            <View className="m-col" style={{ alignItems: "center", gap: "10px", padding: "18px 16px" }}>
              <Text style={{ fontSize: "13px", color: "#f54a45", whiteSpace: "normal", textAlign: "center" }}>
                {loadError}
              </Text>
              <View className="ds-soft-pill" onClick={() => void loadDefinitions()}>
                <Text>重新加载</Text>
              </View>
            </View>
          ) : defs.length === 0 ? (
            <View className="m-empty" style={{ padding: "22px 16px", color: "#8f959e" }}>
              <Text>暂无可用流程模板，请联系管理员配置</Text>
            </View>
          ) : (
            <View style={{ display: "flex", flexWrap: "wrap", gap: "8px", padding: "14px 16px" }}>
              {defs.map((d) => {
                const active = selectedDefId === d.id;
                return (
                  <View
                    key={d.id}
                    style={{
                      padding: "7px 13px",
                      borderRadius: "9px",
                      fontSize: "13px",
                      fontWeight: active ? 600 : 500,
                      backgroundColor: active ? "rgba(51, 112, 255, 0.1)" : "#f5f6f8",
                      color: active ? "#3370ff" : "#646a73",
                      border: active ? "0.5px solid rgba(51, 112, 255, 0.28)" : "0.5px solid transparent",
                      maxWidth: "100%",
                      whiteSpace: "normal",
                      textAlign: "center",
                      cursor: "pointer"
                    }}
                    onClick={() => setSelectedDefId(d.id)}
                  >
                    <Text>{getDefinitionLabel(d)}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </MobileFormGroup>

        <MobileFormGroup title="申请信息">
          <MobileFormRow label="申请标题" required>
            <Input
              className="ds-form-input"
              value={title}
              onInput={(e) => setTitle(e.detail.value)}
              placeholder="如：华东项目差旅费用报销申请"
            />
          </MobileFormRow>
          <MobileFormRow label="事由说明" stacked>
            <Textarea
              className="ds-ai-textarea"
              style={{ height: "96px", marginTop: "4px" }}
              value={reason}
              onInput={(e) => setReason(e.detail.value)}
              placeholder="请填写详细申请事由、金额或日期..."
            />
          </MobileFormRow>
        </MobileFormGroup>

        <View
          className="ds-btn-primary-block"
          style={{ opacity: submitting || loadingDefs || defs.length === 0 ? 0.55 : 1 }}
          onClick={() => {
            if (!submitting && !loadingDefs && defs.length > 0) void handleSubmit();
          }}
        >
          <Text>{submitting ? "正在提交..." : "提交审批流程"}</Text>
        </View>
      </View>
    </View>
  );
}
