import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi } from "@/services/api";
import { ui } from "@/platform/bridge";
import { exportStatusTagClass, formatMobileTime, localizeExportStatus } from "@/utils/mobileFormat";
import { getCurrentMobileUser, hasMobilePermission, useMobileUser } from "@/utils/permissions";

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
  const user = useMobileUser();
  const canQueryExports = hasMobilePermission(user, "file:object:query");
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const chatScrollRef = useRef<any>(null);
  const [subTab, setSubTab] = useState<"chat" | "exports">(
    router.params?.tab === "exports" ? "exports" : "chat"
  );
  const [exportTasks, setExportTasks] = useState<ExportTaskSummary[]>([]);
  const [loadingExports, setLoadingExports] = useState(canQueryExports);
  const [exportsError, setExportsError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([
    { role: "assistant", content: "您好，我是企业 RAG 智能助手，可直接询问规章制度、项目知识或流程规范。" }
  ]);

  const loadExports = useCallback(async () => {
    if (!hasMobilePermission(getCurrentMobileUser(), "file:object:query")) {
      setExportTasks([]);
      setExportsError(null);
      setLoadingExports(false);
      return;
    }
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
    if (!canQueryExports) {
      setExportTasks([]);
      setExportsError(null);
      setLoadingExports(false);
      return;
    }
    void loadExports();
  }, [canQueryExports, loadExports]);

  const scrollChatToBottom = useCallback(() => {
    if (process.env.TARO_ENV !== "h5") return;
    setTimeout(() => {
      const el = chatScrollRef.current;
      if (el && typeof el.scrollTop === "number") {
        el.scrollTop = el.scrollHeight;
      }
    }, 30);
  }, []);

  const handleSend = useCallback(
    async (raw?: string) => {
      const q = (typeof raw === "string" ? raw : question).trim();
      if (!q || sendingRef.current) return;
      sendingRef.current = true;
      setQuestion("");
      setMessages((prev) => [...prev, { role: "user", content: q }]);
      setSending(true);
      scrollChatToBottom();
      try {
        const res = await mobileApi.askKnowledge(q);
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: (res?.answer || "已完成检索，但未匹配到相关知识片段。").replace(/\*\*/g, ""),
            citations: Array.isArray(res?.citations) ? res.citations : undefined
          }
        ]);
      } catch (err) {
        ui.toast(err instanceof Error ? err.message : "AI 响应失败");
        setMessages((prev) => [...prev, { role: "assistant", content: "当前 AI 服务暂不可用，请稍后再试。" }]);
      } finally {
        sendingRef.current = false;
        setSending(false);
        scrollChatToBottom();
      }
    },
    [question, scrollChatToBottom]
  );

  const queueExportReport = async () => {
    if (!canQueryExports) return;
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
          canQueryExports ? (
            <View className="ds-nav-right" onClick={() => void queueExportReport()}>
              <AppIcon name="download" size={15} color="#3370ff" />
              <Text>导出报告</Text>
            </View>
          ) : undefined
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
              if (canQueryExports) void loadExports();
            }}
          >
            <Text>{canQueryExports ? `报告下载 (${exportTasks.length})` : "报告下载"}</Text>
          </View>
        </View>
      </View>

      {subTab === "chat" ? (
        <>
          <View
            ref={chatScrollRef}
            className="m-container"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              paddingTop: "4px",
              paddingBottom: "14px"
            }}
          >
            <View style={{ display: "flex", flexWrap: "wrap", gap: "8px", flexShrink: 0 }}>
              {["平台多租户隔离架构是什么？", "如何申请费用报销流程？", "企业数据导出脱敏规范"].map((q) => (
                <Button
                  key={q}
                  disabled={sending}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "999px",
                    backgroundColor: "#ffffff",
                    color: "#3370ff",
                    fontSize: "12.5px",
                    fontWeight: 500,
                    lineHeight: 1.35,
                    boxShadow: "var(--ds-shadow-card)",
                    cursor: sending ? "not-allowed" : "pointer",
                    opacity: sending ? 0.65 : 1
                  }}
                  onClick={() => void handleSend(q)}
                >
                  {q}
                </Button>
              ))}
            </View>

            <View className="m-col" style={{ gap: "10px" }}>
              {messages.map((m, idx) => (
                <View
                  key={`msg-${idx}`}
                  className="m-card m-col"
                  style={{
                    backgroundColor: m.role === "user" ? "#3370ff" : "#ffffff",
                    color: m.role === "user" ? "#ffffff" : "#1f2329",
                    borderRadius: m.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                    padding: "13px 15px"
                  }}
                >
                  <Text
                    style={{
                      fontSize: "14px",
                      lineHeight: 1.55,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word"
                    }}
                  >
                    {m.content}
                  </Text>
                  {m.citations && m.citations.length > 0 && (
                    <View
                      style={{
                        marginTop: "8px",
                        borderTop: "0.5px solid rgba(60, 60, 67, 0.09)",
                        paddingTop: "8px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px"
                      }}
                    >
                      {m.citations.map((c, cIdx) => (
                        <Text
                          key={`cite-${c.citationNo ?? cIdx}-${cIdx}`}
                          style={{
                            display: "block",
                            fontSize: "12px",
                            color: "#646a73",
                            whiteSpace: "normal",
                            wordBreak: "break-word"
                          }}
                        >
                          [{c.citationNo}] {c.docName}：{c.excerpt?.slice(0, 60)}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              ))}
              {sending && (
                <View
                  className="m-card m-col"
                  style={{
                    backgroundColor: "#ffffff",
                    color: "#646a73",
                    borderRadius: "16px 16px 16px 4px",
                    padding: "13px 15px"
                  }}
                >
                  <Text style={{ fontSize: "13.5px" }}>正在检索企业知识库并生成回答…</Text>
                </View>
              )}
            </View>
          </View>

          <View
            className="m-row"
            style={{
              flexShrink: 0,
              backgroundColor: "rgba(255, 255, 255, 0.92)",
              backdropFilter: "blur(20px)",
              borderTop: "0.5px solid rgba(60, 60, 67, 0.09)",
              padding: "10px 14px calc(12px + env(safe-area-inset-bottom))",
              gap: "10px"
            }}
          >
            <View
              style={{
                flex: 1,
                minWidth: 0,
                height: "38px",
                padding: "0 14px",
                borderRadius: "9999px",
                backgroundColor: "#f2f2f7",
                display: "flex",
                alignItems: "center"
              }}
            >
              <Input
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: "36px",
                  fontSize: "14px",
                  color: "#1f2329",
                  backgroundColor: "transparent",
                  border: "none"
                }}
                value={question}
                onInput={(e) => setQuestion(e.detail.value)}
                onConfirm={() => void handleSend()}
                placeholder="输入您的问题..."
              />
            </View>
            <Button
              disabled={sending}
              style={{
                height: "38px",
                padding: "0 16px",
                borderRadius: "9999px",
                backgroundColor: "#3370ff",
                color: "#ffffff",
                fontSize: "13.5px",
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                opacity: sending ? 0.6 : 1
              }}
              onClick={() => {
                if (!sending) void handleSend();
              }}
            >
              {sending ? "思考中" : "发送"}
            </Button>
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
          {!canQueryExports ? (
            <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "8px", color: "#8f959e" }}>
              <AppIcon name="lock" size={28} color="#94a3b8" />
              <Text style={{ fontSize: "14px", fontWeight: 500, color: "#646a73" }}>当前账号暂无报告导出与下载权限</Text>
              <Text style={{ fontSize: "12.5px", color: "#8f959e" }}>如需导出或查看异步报告任务，请联系管理员开通对应权限</Text>
            </View>
          ) : loadingExports && exportTasks.length === 0 ? (
            <View className="m-card m-empty" style={{ color: "#8f959e" }}>
              <Text>正在加载导出任务...</Text>
            </View>
          ) : exportsError && exportTasks.length === 0 ? (
            <View className="m-card m-empty m-col" style={{ alignItems: "center", gap: "10px", color: "#646a73" }}>
              <Text>{exportsError}</Text>
              <View className="ds-soft-pill" onClick={() => void loadExports()}>
                <Text>重新加载</Text>
              </View>
            </View>
          ) : (
            <>
              {exportsError && (
                <View className="m-card m-row">
                  <Text style={{ fontSize: "12.5px", color: "#f54a45", flex: 1, minWidth: 0 }}>
                    {exportsError}
                  </Text>
                  <View className="ds-soft-pill" onClick={() => void loadExports()}>
                    <Text>重试</Text>
                  </View>
                </View>
              )}
              {exportTasks.length === 0 ? (
                <View className="m-card m-empty" style={{ color: "#8f959e" }}>
                  <Text>暂无异步导出任务</Text>
                </View>
              ) : (
                <View className="m-card" style={{ padding: 0, overflow: "hidden" }}>
                  {exportTasks.slice(0, 20).map((t, idx, arr) => (
                    <View
                      key={t.id}
                      className="m-col"
                      style={{
                        gap: "5px",
                        padding: "13px 16px",
                        borderBottom: idx === arr.length - 1 ? "none" : "0.5px solid rgba(60, 60, 67, 0.09)"
                      }}
                    >
                      <View className="m-row" style={{ alignItems: "flex-start" }}>
                        <Text
                          style={{
                            fontWeight: 600,
                            fontSize: "15px",
                            color: "#1f2329",
                            flex: 1,
                            minWidth: 0,
                            wordBreak: "break-word"
                          }}
                        >
                          {t.taskName}
                        </Text>
                        <Text className={`m-tag ${exportStatusTagClass(t.status)}`}>
                          {localizeExportStatus(t.status)}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: "12px",
                          color: "#8f959e",
                          whiteSpace: "normal",
                          wordBreak: "break-word",
                          fontVariantNumeric: "tabular-nums"
                        }}
                      >
                        {t.exportFormat} · {t.traceCode || "-"} · {formatMobileTime(t.createdAt)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}
