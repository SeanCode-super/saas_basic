import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { MobileHeader } from "@/components/MobileHeader";
import {
  mobileApi,
  type MobileAiEngineStatus,
  type MobileCopilotAction,
  type MobileCopilotChart,
  type MobileCopilotToolTrace,
  type MobileVisionExtractResponse
} from "@/services/api";
import { ui } from "@/platform/bridge";
import { exportStatusTagClass, formatMobileTime, localizeExportStatus } from "@/utils/mobileFormat";
import { getCurrentMobileUser, hasMobilePermission, useMobileUser } from "@/utils/permissions";

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  imagePreview?: string;
  toolTraces?: MobileCopilotToolTrace[];
  citations?: Array<{ citationNo: number; docName: string; excerpt: string }>;
  chart?: MobileCopilotChart;
  actions?: MobileCopilotAction[];
}

interface ExportTaskSummary {
  id: number;
  taskName: string;
  exportFormat: string;
  status: string;
  traceCode?: string;
  createdAt?: string;
}

const TAB_BAR_PATHS = new Set([
  "/pages/index/index",
  "/pages/workflow/list",
  "/pages/crm/customers",
  "/pages/contact/index",
  "/pages/profile/profile"
]);

const VISION_PRESETS = [
  { key: "WECHAT_CHAT", label: "微信截图" },
  { key: "BUSINESS_CARD", label: "扫名片" },
  { key: "PRICE_LIST", label: "价目/户型" },
  { key: "RECEIPT_VOUCHER", label: "票据凭证" }
];

const FALLBACK_PROMPTS = [
  "梳理当前待我审批的业务单据优先级",
  "汇总今日核心经营指标与异常提醒",
  "按业务模块统计操作审计频次分布"
];

export default function AiAssistantPage() {
  const router = useRouter();
  const user = useMobileUser();
  const canQueryExports = hasMobilePermission(user, "file:object:query");

  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const initialPromptHandledRef = useRef(false);
  const chatScrollRef = useRef<any>(null);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<any>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [subTab, setSubTab] = useState<"chat" | "exports">(
    router.params?.tab === "exports" ? "exports" : "chat"
  );
  const [engineStatus, setEngineStatus] = useState<MobileAiEngineStatus | null>(null);
  const [suggestedPrompts, setSuggestedPrompts] = useState<string[]>(FALLBACK_PROMPTS);
  const [exportTasks, setExportTasks] = useState<ExportTaskSummary[]>([]);
  const [loadingExports, setLoadingExports] = useState(canQueryExports);
  const [exportsError, setExportsError] = useState<string | null>(null);

  // Voice & Vision state
  const [recording, setRecording] = useState(false);
  const [visionPanelOpen, setVisionPanelOpen] = useState(false);
  const [visionPreset, setVisionPreset] = useState("WECHAT_CHAT");
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<MobileVisionExtractResponse | null>(null);
  const [visionPreview, setVisionPreview] = useState<string | null>(null);
  const [expandedCiteKey, setExpandedCiteKey] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: "assistant",
      content:
        "您好，我是天枢 AI 经营助手 2.0。支持实时语音提问、拍照/微信截图结构化识别，以及直连业务数据与企业知识库溯源问答。"
    }
  ]);

  useEffect(() => {
    mobileApi.aiEngineStatus().then((st) => st && setEngineStatus(st)).catch(() => {});
    mobileApi
      .aiSuggestedPrompts()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setSuggestedPrompts(list.slice(0, 5));
      })
      .catch(() => {});
    return () => {
      try {
        recognitionRef.current?.stop?.();
        mediaRecorderRef.current?.stop?.();
      } catch {
        // ignore
      }
    };
  }, []);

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

  const navigateAction = useCallback((url?: string) => {
    if (!url) return;
    const base = url.split("?")[0];
    if (TAB_BAR_PATHS.has(base)) {
      void Taro.switchTab({ url: base });
    } else {
      void Taro.navigateTo({ url });
    }
  }, []);

  const handleSend = useCallback(
    async (raw?: string, attachedImage?: { base64: string; mimeType: string }) => {
      const q = (typeof raw === "string" ? raw : question).trim();
      if (!q || sendingRef.current) return;
      sendingRef.current = true;
      setQuestion("");
      const nextUserTurn: ChatTurn = { role: "user", content: q, imagePreview: attachedImage?.base64 };
      setMessages((prev) => [...prev, nextUserTurn]);
      setSending(true);
      scrollChatToBottom();
      try {
        const res = await mobileApi.copilotAsk({
          messages: [
            ...messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
            { role: "user", content: q }
          ],
          enableTools: true,
          enableRag: true,
          pageRoute: "/pages/ai/index",
          pageTitle: "移动端 AI 助手",
          attachmentImageBase64: attachedImage?.base64,
          attachmentMimeType: attachedImage?.mimeType
        });
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: (res?.answer || "已完成检索，请查看下方业务工具返回摘要。").replace(/\*\*/g, ""),
            toolTraces: Array.isArray(res?.toolTraces) ? res.toolTraces : undefined,
            citations: Array.isArray(res?.citations) ? res.citations : undefined,
            chart: res?.chart,
            actions: Array.isArray(res?.actions) ? res.actions : undefined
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
    [messages, question, scrollChatToBottom]
  );

  // Auto-run prompt passed via URL query (?prompt=...)
  useEffect(() => {
    const rawPrompt = router.params?.prompt;
    if (rawPrompt && !initialPromptHandledRef.current) {
      initialPromptHandledRef.current = true;
      const decoded = decodeURIComponent(rawPrompt);
      if (decoded.trim()) {
        setSubTab("chat");
        void handleSend(decoded.trim());
      }
    }
  }, [router.params?.prompt, handleSend]);

  const handleVoiceToggle = useCallback(async () => {
    if (process.env.TARO_ENV !== "h5") {
      ui.toast("请在 H5 或支持录音的终端中使用语音输入");
      return;
    }
    if (recording) {
      try {
        recognitionRef.current?.stop?.();
        mediaRecorderRef.current?.stop?.();
      } catch {
        // ignore
      }
      setRecording(false);
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = "zh-CN";
        rec.continuous = false;
        rec.interimResults = true;
        rec.onstart = () => setRecording(true);
        rec.onresult = (event: any) => {
          let txt = "";
          for (let i = 0; i < event.results.length; i += 1) {
            txt += event.results[i][0]?.transcript || "";
          }
          if (txt.trim()) setQuestion(txt.trim());
        };
        rec.onerror = () => {
          setRecording(false);
          ui.toast("未捕获到清晰语音，请重试");
        };
        rec.onend = () => setRecording(false);
        recognitionRef.current = rec;
        rec.start();
        return;
      } catch {
        // fall through to MediaRecorder
      }
    }

    if (navigator.mediaDevices && typeof (window as any).MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new (window as any).MediaRecorder(stream);
        audioChunksRef.current = [];
        mr.ondataavailable = (ev: any) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        mr.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const res = await mobileApi.transcribeAudioAi({
                audioBase64: String(reader.result || ""),
                format: "webm",
                sceneHint: "移动端语音指令"
              });
              if (res?.success && res.transcript) {
                setQuestion(res.transcript);
                ui.toast("语音转写完成", "success");
              } else {
                ui.toast(res?.message || "未配置云端语音转写密钥，可直接文字输入");
              }
            } catch {
              ui.toast("云端转写暂不可用，请直接文字输入");
            }
          };
          reader.readAsDataURL(blob);
        };
        mediaRecorderRef.current = mr;
        mr.start();
        setRecording(true);
        ui.toast("正在录音，再点一次停止并转写");
      } catch {
        ui.toast("无法访问麦克风，请检查浏览器权限");
      }
    } else {
      ui.toast("当前终端暂不支持语音录制，请直接输入文字");
    }
  }, [recording]);

  const triggerVisionPicker = useCallback(() => {
    if (process.env.TARO_ENV !== "h5") {
      ui.toast("当前仅在 H5 端支持本地图片上传");
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 6 * 1024 * 1024) {
        ui.toast("图片大小请控制在 6MB 以内");
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || "");
        setVisionPreview(dataUrl);
        setVisionLoading(true);
        setVisionResult(null);
        try {
          const res = await mobileApi.extractVisionAi({
            imageBase64: dataUrl,
            mimeType: file.type || "image/png",
            preset: visionPreset
          });
          setVisionResult(res);
          if (res?.success) ui.toast("AI 识图提取完成", "success");
        } catch (err) {
          ui.toast(err instanceof Error ? err.message : "识图请求失败");
        } finally {
          setVisionLoading(false);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }, [visionPreset]);

  const queueExportReport = async () => {
    if (!canQueryExports) return;
    try {
      const res = await mobileApi.submitExportTask({
        taskName: "移动端AI问答摘要报告",
        sourceType: "DATASET",
        sourceCode: "crm_customer",
        exportFormat: "XLSX",
        async: true
      });
      ui.toast(`已入队 ${res?.traceCode || "异步任务"}`, "success");
      setSubTab("exports");
      void loadExports();
    } catch (err) {
      ui.toast(err instanceof Error ? err.message : "发起导出失败");
    }
  };

  const renderMobileChart = (chart: MobileCopilotChart) => {
    const rows = chart.rows || [];
    const xKey = chart.chartXAxis;
    const yKey = chart.chartSeriesField;
    if (!rows.length || !xKey || !yKey) return null;
    const sliced = rows.slice(0, 6);
    const maxVal = Math.max(1, ...sliced.map((r) => Number(r[yKey] ?? 0)));
    return (
      <View
        style={{
          marginTop: "8px",
          padding: "10px",
          borderRadius: "10px",
          backgroundColor: "#f7f9fc",
          border: "0.5px solid rgba(51, 112, 255, 0.14)"
        }}
      >
        <View className="m-row" style={{ justifyContent: "space-between", marginBottom: "8px" }}>
          <Text style={{ fontSize: "12px", fontWeight: 700, color: "#1f2329" }}>
            {chart.chartTitle || "实时数据分析"}
          </Text>
          <Text style={{ fontSize: "11px", color: "#8f959e" }}>{chart.rowCount || rows.length} 项</Text>
        </View>
        <View className="m-col" style={{ gap: "6px" }}>
          {sliced.map((r, i) => {
            const label = String(r[xKey] ?? "-");
            const val = Number(r[yKey] ?? 0);
            const pct = Math.max(6, Math.min(100, Math.round((val / maxVal) * 100)));
            return (
              <View key={`${label}_${i}`} className="m-col" style={{ gap: "2px" }}>
                <View className="m-row" style={{ justifyContent: "space-between", fontSize: "11.5px" }}>
                  <Text style={{ color: "#334155", maxWidth: "68%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {label}
                  </Text>
                  <Text style={{ fontWeight: 600, color: "#3370ff", fontVariantNumeric: "tabular-nums" }}>
                    {val}
                  </Text>
                </View>
                <View style={{ height: "6px", borderRadius: "999px", backgroundColor: "#e6eeff", overflow: "hidden" }}>
                  <View style={{ width: `${pct}%`, height: "100%", borderRadius: "999px", backgroundColor: "#3370ff" }} />
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <View
      className="m-page"
      style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}
    >
      <MobileHeader
        title="天枢 AI 助手 2.0"
        rightText={canQueryExports ? "导出报告" : undefined}
        onRightClick={canQueryExports ? () => void queueExportReport() : undefined}
      />

      {/* Engine Status Strip */}
      <View
        className="m-row"
        style={{
          padding: "6px 14px",
          backgroundColor: "#f8fafc",
          borderBottom: "0.5px solid rgba(60, 60, 67, 0.08)",
          justifyContent: "space-between",
          alignItems: "center",
          flexShrink: 0
        }}
      >
        <View className="m-row" style={{ gap: "6px", alignItems: "center" }}>
          <View
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "999px",
              backgroundColor: engineStatus?.hasLiveModel ? "#10b981" : "#f59e0b"
            }}
          />
          <Text style={{ fontSize: "11.5px", color: "#475569", fontWeight: 500 }}>
            {engineStatus?.hasLiveModel
              ? `真实大模型已通电 · ${engineStatus.activeModelName}`
              : `业务工具引擎 · 已接入 ${engineStatus?.registeredToolsCount ?? 4} 个实时工具`}
          </Text>
        </View>
        {canQueryExports && (
          <View className="m-row" style={{ gap: "8px" }}>
            <Text
              style={{
                fontSize: "11.5px",
                fontWeight: subTab === "chat" ? 700 : 500,
                color: subTab === "chat" ? "#3370ff" : "#8f959e"
              }}
              onClick={() => setSubTab("chat")}
            >
              对话
            </Text>
            <Text
              style={{
                fontSize: "11.5px",
                fontWeight: subTab === "exports" ? 700 : 500,
                color: subTab === "exports" ? "#3370ff" : "#8f959e"
              }}
              onClick={() => {
                setSubTab("exports");
                void loadExports();
              }}
            >
              导出({exportTasks.length})
            </Text>
          </View>
        )}
      </View>

      {subTab === "chat" ? (
        <>
          {/* Dynamic Suggested Prompts */}
          <View
            style={{
              display: "flex",
              flexDirection: "row",
              gap: "6px",
              overflowX: "auto",
              padding: "8px 14px",
              flexShrink: 0,
              backgroundColor: "#ffffff",
              borderBottom: "0.5px solid rgba(60, 60, 67, 0.06)"
            }}
          >
            {suggestedPrompts.map((p) => (
              <View
                key={p}
                style={{
                  flexShrink: 0,
                  padding: "5px 10px",
                  borderRadius: "999px",
                  backgroundColor: "#f2f5ff",
                  border: "0.5px solid rgba(51, 112, 255, 0.2)",
                  fontSize: "11.5px",
                  color: "#3370ff"
                }}
                onClick={() => {
                  if (!sending) void handleSend(p);
                }}
              >
                <Text>{p.length > 18 ? `${p.slice(0, 18)}…` : p}</Text>
              </View>
            ))}
          </View>

          {/* Collapsible Multimodal Vision Panel */}
          {visionPanelOpen && (
            <View
              style={{
                margin: "8px 14px 0",
                padding: "11px 12px",
                borderRadius: "12px",
                backgroundColor: "#ffffff",
                border: "1px solid rgba(51, 112, 255, 0.2)",
                flexShrink: 0
              }}
            >
              <View className="m-row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <Text style={{ fontSize: "13px", fontWeight: 700, color: "#1f2329" }}>多模态拍照 / 截图识别</Text>
                <Text style={{ fontSize: "12px", color: "#8f959e" }} onClick={() => setVisionPanelOpen(false)}>
                  收起
                </Text>
              </View>
              <View className="m-row" style={{ gap: "6px", flexWrap: "wrap", marginBottom: "8px" }}>
                {VISION_PRESETS.map((p) => (
                  <View
                    key={p.key}
                    style={{
                      padding: "4px 10px",
                      borderRadius: "999px",
                      fontSize: "11.5px",
                      backgroundColor: visionPreset === p.key ? "#3370ff" : "#f2f3f5",
                      color: visionPreset === p.key ? "#ffffff" : "#4e5969",
                      fontWeight: visionPreset === p.key ? 600 : 400
                    }}
                    onClick={() => setVisionPreset(p.key)}
                  >
                    <Text>{p.label}</Text>
                  </View>
                ))}
              </View>
              <Button
                style={{
                  height: "36px",
                  lineHeight: "36px",
                  borderRadius: "10px",
                  backgroundColor: "#eef4ff",
                  color: "#3370ff",
                  fontSize: "13px",
                  fontWeight: 600
                }}
                onClick={triggerVisionPicker}
              >
                {visionLoading ? "AI 视觉解析中…" : "选择图片 / 拍照立即提取"}
              </Button>

              {visionResult && (
                <View style={{ marginTop: "8px", padding: "8px 10px", borderRadius: "8px", backgroundColor: "#f7f8fa" }}>
                  <Text style={{ fontSize: "12px", fontWeight: 600, color: "#1f2329", display: "block" }}>
                    {visionResult.summary}
                  </Text>
                  <Text style={{ fontSize: "11px", color: "#646a73", display: "block", marginTop: "4px" }}>
                    {visionResult.guidance}
                  </Text>
                  {visionPreview && (
                    <Text
                      style={{
                        display: "inline-block",
                        marginTop: "6px",
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "#3370ff"
                      }}
                      onClick={() => {
                        setVisionPanelOpen(false);
                        void handleSend(`请结合业务数据深入分析这张${VISION_PRESETS.find((x) => x.key === visionPreset)?.label || "图片"}并给出行动建议`, {
                          base64: visionPreview,
                          mimeType: "image/png"
                        });
                      }}
                    >
                      发给 AI 助手继续深度分析 →
                    </Text>
                  )}
                </View>
              )}
            </View>
          )}

          {/* Chat messages list */}
          <View
            ref={chatScrollRef}
            className="m-container"
            style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingTop: "10px", paddingBottom: "14px" }}
          >
            <View className="m-col" style={{ gap: "10px" }}>
              {messages.map((m, i) => (
                <View
                  key={i}
                  className="m-card m-col"
                  style={{
                    backgroundColor: m.role === "user" ? "#3370ff" : "#ffffff",
                    color: m.role === "user" ? "#ffffff" : "#1f2329",
                    borderRadius: m.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                    padding: "12px 14px",
                    gap: "6px"
                  }}
                >
                  {/* Tool traces */}
                  {m.role === "assistant" && m.toolTraces && m.toolTraces.length > 0 && (
                    <View className="m-row" style={{ flexWrap: "wrap", gap: "5px" }}>
                      {m.toolTraces.map((t, idx) => (
                        <Text
                          key={`${t.toolCode}_${idx}`}
                          style={{
                            fontSize: "10.5px",
                            padding: "2px 7px",
                            borderRadius: "999px",
                            backgroundColor: t.success ? "#ecfdf5" : "#fff7ed",
                            color: t.success ? "#047857" : "#c2410c",
                            fontWeight: 500
                          }}
                        >
                          {t.success ? "✓" : "!"} {t.toolName}
                          {t.latencyMs ? ` ${t.latencyMs}ms` : ""}
                        </Text>
                      ))}
                    </View>
                  )}

                  {m.imagePreview && (
                    <img
                      src={m.imagePreview}
                      alt="上传图片"
                      style={{ maxHeight: "140px", borderRadius: "8px", objectFit: "contain" }}
                    />
                  )}

                  <Text
                    style={{
                      fontSize: "13.5px",
                      lineHeight: 1.55,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word"
                    }}
                  >
                    {m.content}
                  </Text>

                  {/* Mobile inline bar chart */}
                  {m.role === "assistant" && m.chart ? renderMobileChart(m.chart) : null}

                  {/* Clickable RAG Citations */}
                  {m.role === "assistant" && m.citations && m.citations.length > 0 && (
                    <View className="m-col" style={{ gap: "4px", marginTop: "4px", paddingTop: "6px", borderTop: "0.5px solid rgba(60,60,67,0.08)" }}>
                      <View className="m-row" style={{ flexWrap: "wrap", gap: "5px" }}>
                        {m.citations.map((c) => {
                          const cKey = `${i}_${c.citationNo}`;
                          const active = expandedCiteKey === cKey;
                          return (
                            <Text
                              key={cKey}
                              style={{
                                fontSize: "11px",
                                padding: "2px 7px",
                                borderRadius: "999px",
                                backgroundColor: active ? "#3370ff" : "#f2f5ff",
                                color: active ? "#ffffff" : "#3370ff"
                              }}
                              onClick={() => setExpandedCiteKey(active ? null : cKey)}
                            >
                              [{c.citationNo}] {c.docName}
                            </Text>
                          );
                        })}
                      </View>
                      {m.citations.map((c) => {
                        const cKey = `${i}_${c.citationNo}`;
                        if (expandedCiteKey !== cKey) return null;
                        return (
                          <Text
                            key={`${cKey}_ex`}
                            style={{
                              fontSize: "11.5px",
                              color: "#4e5969",
                              backgroundColor: "#f7f8fa",
                              padding: "7px 9px",
                              borderRadius: "8px",
                              lineHeight: 1.45,
                              whiteSpace: "normal"
                            }}
                          >
                            原文：{c.excerpt}
                          </Text>
                        );
                      })}
                    </View>
                  )}

                  {/* Clickable Action Buttons */}
                  {m.role === "assistant" && m.actions && m.actions.length > 0 && (
                    <View className="m-row" style={{ flexWrap: "wrap", gap: "6px", marginTop: "4px" }}>
                      {m.actions.map((act, idx) => (
                        <View
                          key={`${act.label}_${idx}`}
                          style={{
                            padding: "5px 10px",
                            borderRadius: "8px",
                            backgroundColor: "#eef4ff",
                            color: "#3370ff",
                            fontSize: "12px",
                            fontWeight: 600
                          }}
                          onClick={() => navigateAction(act.mobileRoutePath || act.routePath)}
                        >
                          <Text>{act.label} →</Text>
                        </View>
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
                    padding: "12px 14px"
                  }}
                >
                  <Text style={{ fontSize: "13px" }}>AI 正在实时调用业务工具并综合分析…</Text>
                </View>
              )}
            </View>
          </View>

          {/* Multimodal Composer */}
          <View
            className="m-row"
            style={{
              flexShrink: 0,
              backgroundColor: "rgba(255, 255, 255, 0.95)",
              backdropFilter: "blur(20px)",
              borderTop: "0.5px solid rgba(60, 60, 67, 0.09)",
              padding: "9px 12px calc(11px + env(safe-area-inset-bottom))",
              gap: "8px",
              alignItems: "center"
            }}
          >
            <View
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "999px",
                backgroundColor: recording ? "#fee2e2" : "#f2f3f5",
                color: recording ? "#ef4444" : "#4e5969",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
              onClick={() => void handleVoiceToggle()}
            >
              <Text style={{ fontSize: "11px", fontWeight: 700 }}>{recording ? "停" : "语音"}</Text>
            </View>
            <View
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "999px",
                backgroundColor: visionPanelOpen ? "#eef4ff" : "#f2f3f5",
                color: visionPanelOpen ? "#3370ff" : "#4e5969",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
              onClick={() => setVisionPanelOpen((v) => !v)}
            >
              <Text style={{ fontSize: "11px", fontWeight: 700 }}>识图</Text>
            </View>
            <View
              style={{
                flex: 1,
                minWidth: 0,
                height: "36px",
                padding: "0 12px",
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
                  height: "34px",
                  fontSize: "13.5px",
                  color: "#1f2329",
                  backgroundColor: "transparent",
                  border: "none"
                }}
                value={question}
                onInput={(e) => setQuestion(e.detail.value)}
                onConfirm={() => void handleSend()}
                placeholder={recording ? "正在聆听说话…" : "问数据、查审批或语音说话…"}
              />
            </View>
            <Button
              disabled={sending}
              style={{
                height: "36px",
                padding: "0 14px",
                borderRadius: "9999px",
                backgroundColor: "#3370ff",
                color: "#ffffff",
                fontSize: "13px",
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
              {sending ? "…" : "发送"}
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
                  <Text style={{ fontSize: "12.5px", color: "#f54a45", flex: 1, minWidth: 0 }}>{exportsError}</Text>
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
