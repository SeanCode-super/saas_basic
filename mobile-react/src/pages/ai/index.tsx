import { useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import { MobileHeader } from "@/components/MobileHeader";
import { mobileApi } from "@/services/api";
import { ui } from "@/platform/bridge";

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  citations?: Array<{ citationNo: number; docName: string; excerpt: string }>;
}

export default function AiAssistantPage() {
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([
    { role: "assistant", content: "您好，我是企业 RAG 智能助手，可直接询问规章制度、项目知识或流程规范。" }
  ]);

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

  return (
    <View className="m-page">
      <MobileHeader title="AI 企业知识助手" subtitle="Hybrid RAG 混合检索" showBack />
      <View className="m-container">
        <View style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {["平台多租户隔离架构是什么？", "如何申请费用报销流程？"].map((q) => (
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
              <Text style={{ fontSize: "13px", whiteSpace: "pre-wrap" }}>{m.content}</Text>
              {m.citations && m.citations.length > 0 && (
                <View style={{ marginTop: "6px", borderTop: "1px solid #e2e8f0", paddingTop: "6px" }}>
                  {m.citations.map((c) => (
                    <Text key={c.citationNo} className="m-subtitle" style={{ display: "block" }}>
                      [{c.citationNo}] {c.docName}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          ))}
        </View>

        <View
          className="m-row"
          style={{
            position: "sticky",
            bottom: "0",
            backgroundColor: "#f8fafc",
            padding: "10px 0",
            marginTop: "8px"
          }}
        >
          <Input
            className="m-input"
            value={question}
            onInput={(e) => setQuestion(e.detail.value)}
            onConfirm={() => void handleSend()}
            placeholder="输入您的问题..."
          />
          <View className="m-btn m-btn-primary" onClick={() => void handleSend()}>
            <Text>{sending ? "思考中" : "发送"}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
