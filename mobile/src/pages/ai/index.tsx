import { useCallback, useEffect, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi } from "@/services/api";
import { ui } from "@/platform/bridge";
import { exportStatusTagClass, formatMobileTime, localizeExportStatus } from "@/utils/mobileFormat";

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  citations?: Array<{ citationNo: number; docName: string; excerpt: string }>;
}

interface ExportTaskSummary {
  id: number;
  taskName: string;
  exportFormat: string;
  status: string;
  traceCode?: string;
  createdAt?: string;
}

export default function AiAssistantPage() {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [subTab, setSubTab] = useState<"chat" | "exports">(
    router.params?.tab === "exports" ? "exports" : "chat"
  );
  const [exportTasks, setExportTasks] = useState<ExportTaskSummary[]>([]);
  const [loadingExports, setLoadingExports] = useState(true);
  const [exportsError, setExportsError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([
    { role: "assistant", content: "您好，我是企业 RAG 智能助手，可直接询问规章制度、项目知识或流程规范。" }
  ]);

  const loadExports = useCallback(async () => {
    setLoadingExports(true);
    setExportsError(null);
    try {
      const list = await mobileApi.exportTasks();
      setExportTasks(Array.isArray(list) ? list : []);
    } catch (err) {
      setExportsError(err instanceof Error ? err.message : "加载导出任务失败，请稍后重试");
    } finally {
      setLoadingExports(false);
    }
  }, []);

  useEffect(() => {
    void loadExports();
  }, [loadExports]);

  const handleSend = async (raw?: string) => {
    const q = (raw ?? question).trim();
    if (!q || sending) return;
    setQuestion("");
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setSending(true);
    try {
      const res = await mobileApi.askKnowledge(q);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: (res.answer || "已完成检索，但未匹配到相关知识片段。").replace(/\*\*/g, ""),
          citations: res.citations
        }
      ]);
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "AI 响应失败");
      setMessages((prev) => [...prev, { role: "assistant", content: "当前 AI 服务暂不可用，请稍后再试。" }]);
    } finally {
      setSending(false);
    }
  };

  const queueExportReport = async () => {
    try {
      const res = await mobileApi.submitExportTask({
        taskName: "移动端AI问答摘要报告",
        sourceType: "DATASET",
        sourceCode: "crm_customer",
        exportFormat: "PDF",
        async: true
      });
      ui.toast(`已提交报告生成任务 ${res?.traceCode || ""}`, "success");
      setSubTab("exports");
      void loadExports();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "提交导出失败");
    }
  };

  return (
    <View
      className="m-page m-page--inner"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        minHeight: "100vh",
        paddingBottom: 0,
        overflow: "hidden"
      }}
    >
      <MobileHeader
        title="AI 企业知识助手"
        subtitle="Hybrid RAG 混合检索与报告导出"
        showBack
        right={
          <View className="m-btn m-btn-soft" onClick={() => void queueExportReport()}>
            <Text>导出报告</Text>
          </View>
        }
      />

      <View className="m-container" style={{ paddingBottom: "8px", flexShrink: 0 }}>
        <View className="m-seg">
          <View className={`m-seg-item ${subTab === "chat" ? "m-seg-active" : ""}`} onClick={() => setSubTab("chat")}>
            <Text>智能问答</Text>
          </View>
          <View
            className={`m-seg-item ${subTab === "exports" ? "m-seg-active" : ""}`}
            onClick={() => {
              setSubTab("exports");
              void loadExports();
            }}
          >
            <Text>报告下载 ({exportTasks.length})</Text>
          </View>
        </View>
      </View>

      {subTab === "chat" ? (
        <>
          <View
            className="m-container"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              paddingTop: "4px",
              paddingBottom: "12px"
            }}
          >
            <View style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {["平台多租户隔离架构是什么？", "如何申请费用报销流程？", "企业数据导出脱敏规范"].map((q) => (
                <View key={q} className="m-btn m-btn-soft" onClick={() => void handleSend(q)}>
                  <Text>{q}</Text>
                </View>
              ))}
            </View>

            <View className="m-col" style={{ gap: "10px" }}>
              {messages.map((m, idx) => (
                <View
                  key={idx}
                  className="m-card m-col"
                  style={{
                    backgroundColor: m.role === "user" ? "#1677ff" : "#ffffff",
                    color: m.role === "user" ? "#ffffff" : "#0f172a"
                  }}
                >
                  <Text style={{ fontSize: "13px", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    {m.content}
                  </Text>
                  {m.citations && m.citations.length > 0 && (
                    <View style={{ marginTop: "6px", borderTop: "1px solid #e2e8f0", paddingTop: "6px" }}>
                      {m.citations.map((c) => (
                        <Text
                          key={c.citationNo}
                          className="m-subtitle"
                          style={{ display: "block", whiteSpace: "normal", wordBreak: "break-word" }}
                        >
                          [{c.citationNo}] {c.docName}：{c.excerpt?.slice(0, 60)}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              ))}
            </View>
          </View>

          <View
            className="m-row"
            style={{
              flexShrink: 0,
              backgroundColor: "rgba(255, 255, 255, 0.94)",
              borderTop: "1px solid rgba(226, 232, 240, 0.85)",
              padding: "10px 14px calc(12px + env(safe-area-inset-bottom))"
            }}
          >
            <Input
              className="m-input"
              style={{ flex: 1, minWidth: 0 }}
              value={question}
              onInput={(e) => setQuestion(e.detail.value)}
              onConfirm={() => void handleSend()}
              placeholder="输入您的问题..."
            />
            <View
              className="m-btn m-btn-primary"
              style={{ opacity: sending ? 0.65 : 1 }}
              onClick={() => {
                if (!sending) void handleSend();
              }}
            >
              <Text>{sending ? "思考中" : "发送"}</Text>
            </View>
          </View>
        </>
      ) : (
        <View
          className="m-container"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            paddingTop: "4px",
            paddingBottom: "calc(24px + env(safe-area-inset-bottom))"
          }}
        >
          {loadingExports && exportTasks.length === 0 ? (
            <View className="m-card m-empty">
              <Text>正在加载导出任务...</Text>
            </View>
          ) : exportsError && exportTasks.length === 0 ? (
            <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px" }}>
              <Text>{exportsError}</Text>
              <View className="m-btn m-btn-soft" onClick={() => void loadExports()}>
                <Text>重新加载</Text>
              </View>
            </View>
          ) : (
            <>
              {exportsError && (
                <View className="m-card m-row">
                  <Text className="m-subtitle" style={{ color: "#dc2626", flex: 1, minWidth: 0 }}>
                    {exportsError}
                  </Text>
                  <View className="m-btn m-btn-soft" onClick={() => void loadExports()}>
                    <Text>重试</Text>
                  </View>
                </View>
              )}
              {exportTasks.length === 0 ? (
                <View className="m-card m-empty">
                  <Text>暂无异步导出任务</Text>
                </View>
              ) : (
                exportTasks.slice(0, 20).map((t) => (
                  <View key={t.id} className="m-card m-col" style={{ gap: "4px" }}>
                    <View className="m-row" style={{ alignItems: "flex-start" }}>
                      <Text style={{ fontWeight: 600, flex: 1, minWidth: 0, wordBreak: "break-word" }}>
                        {t.taskName}
                      </Text>
                      <Text className={`m-tag ${exportStatusTagClass(t.status)}`}>
                        {localizeExportStatus(t.status)}
                      </Text>
                    </View>
                    <Text className="m-subtitle" style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
                      {t.exportFormat} · {t.traceCode || "-"} · {formatMobileTime(t.createdAt)}
                    </Text>
                  </View>
                ))
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}
