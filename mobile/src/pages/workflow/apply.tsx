import { useEffect, useState } from "react";
import { Input, Text, Textarea, View } from "@tarojs/components";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi, type MobileWorkflowDefinition } from "@/services/api";
import { nav, ui } from "@/platform/bridge";

export default function WorkflowApplyPage() {
  const [defs, setDefs] = useState<MobileWorkflowDefinition[]>([]);
  const [selectedDefId, setSelectedDefId] = useState<number>(0);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void mobileApi.definitions().then((list) => {
      setDefs(list || []);
      if (list && list.length > 0) setSelectedDefId(list[0].id);
    });
  }, []);

  const handleSubmit = async () => {
    if (!title.trim()) {
      ui.toast("请输入申请标题");
      return;
    }
    setSubmitting(true);
    try {
      await mobileApi.startWorkflow(
        selectedDefId || 1,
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
    <View className="m-page">
      <MobileHeader title="发起流程审批" showBack />
      <View className="m-container">
        <View className="m-card m-col" style={{ gap: "12px" }}>
          <Text style={{ fontWeight: 600 }}>选择流程模板</Text>
          <View style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {defs.map((d) => (
              <View
                key={d.id}
                className={`m-btn ${selectedDefId === d.id ? "m-btn-primary" : "m-btn-outline"}`}
                onClick={() => setSelectedDefId(d.id)}
              >
                <Text>{d.name}</Text>
              </View>
            ))}
          </View>

          <View className="m-col">
            <Text style={{ fontSize: "12px", color: "#475569" }}>申请标题</Text>
            <Input
              className="m-input"
              value={title}
              onInput={(e) => setTitle(e.detail.value)}
              placeholder="如：华东项目差旅费用报销申请"
            />
          </View>
          <View className="m-col">
            <Text style={{ fontSize: "12px", color: "#475569" }}>事由说明</Text>
            <Textarea
              className="m-textarea"
              value={reason}
              onInput={(e) => setReason(e.detail.value)}
              placeholder="请填写详细申请事由、金额或日期..."
            />
          </View>
          <View
            className="m-btn m-btn-primary m-btn-block"
            onClick={() => {
              if (!submitting) void handleSubmit();
            }}
          >
            <Text>{submitting ? "正在提交..." : "提交审批流程"}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
