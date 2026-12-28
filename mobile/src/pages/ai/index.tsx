import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Image, Input, Text, View } from "@tarojs/components";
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
  visionCard?: MobileVisionExtractResponse;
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

const FALLBACK_PROMPTS = [
  "梳理当前待我审批的业务单据优先级",
  "汇总今日核心经营指标与异常提醒",
  "按业务模块统计操作审计频次分布"
];

const FIELD_LABELS: Record<string, string> = {
  detectedTypeLabel: "识别类型",
  customerName: "客户/联系人",
  phone: "联系电话",
  budget: "预算/金额",
  projectOrProduct: "涉及项目/产品",
  intentLevel: "意向等级",
  objections: "核心顾虑",
  nextAction: "建议下一步",
  company: "公司",
  title: "职务",
  layout: "户型/规格",
  area: "面积/参数",
  totalPrice: "总价",
  unitPrice: "单价",
  amount: "金额",
  date: "日期"
};

/**
 * 移动端干净排版渲染器：彻底消除 ### / > / --- / ** 等工程师感 Markdown 裸符号。
 */
function renderCleanMobileText(raw: string, isUser: boolean) {
  if (isUser) {
    return (
      <Text style={{ fontSize: "13.5px", lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
        {raw}
      </Text>
    );
  }
  const lines = (raw || "").split(/\r?\n/);
  const nodes: any[] = [];
  lines.forEach((origLine, idx) => {
    const trimmed = origLine.trim();
    if (!trimmed) return;

    if (/^-{3,}$/.test(trimmed)) {
      nodes.push(
        <View
          key={`hr_${idx}`}
          style={{ height: "1px", backgroundColor: "rgba(60, 60, 67, 0.08)", margin: "6px 0" }}
        />
      );
      return;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      const text = headingMatch[1].replace(/\*\*/g, "").replace(/\*/g, "").trim();
      nodes.push(
        <Text
          key={`h_${idx}`}
          style={{
            display: "block",
            fontSize: "13.5px",
            fontWeight: 700,
            color: "#1f2329",
            marginTop: idx === 0 ? "0" : "6px",
            marginBottom: "2px",
            lineHeight: 1.45
          }}
        >
          {text}
        </Text>
      );
      return;
    }

    if (trimmed.startsWith(">")) {
      const text = trimmed.replace(/^>\s*/, "").replace(/\*\*/g, "").replace(/\*/g, "").trim();
      nodes.push(
        <View
          key={`q_${idx}`}
          style={{
            backgroundColor: "#f3f6ff",
            borderLeft: "3px solid #3370ff",
            borderRadius: "6px",
            padding: "6px 9px",
            margin: "4px 0"
          }}
        >
          <Text style={{ fontSize: "12px", color: "#4e5969", lineHeight: 1.5, whiteSpace: "normal" }}>
            {text}
          </Text>
        </View>
      );
      return;
    }

    if (/^[-•]\s+/.test(trimmed)) {
      const body = trimmed.replace(/^[-•]\s+/, "");
      const boldSplit = body.match(/^\*\*(.+?)\*\*[：:]?\s*(.*)$/);
      if (boldSplit) {
        nodes.push(
          <View key={`li_${idx}`} className="m-row" style={{ alignItems: "flex-start", gap: "6px", marginTop: "3px" }}>
            <Text style={{ color: "#3370ff", fontSize: "13px", lineHeight: 1.5, flexShrink: 0 }}>•</Text>
            <Text style={{ fontSize: "13px", color: "#334155", lineHeight: 1.55, flex: 1, whiteSpace: "normal" }}>
              <Text style={{ fontWeight: 700, color: "#1f2329" }}>{boldSplit[1]}</Text>
              {boldSplit[2] ? `：${boldSplit[2].replace(/\*\*/g, "")}` : ""}
            </Text>
          </View>
        );
      } else {
        nodes.push(
          <View key={`li_${idx}`} className="m-row" style={{ alignItems: "flex-start", gap: "6px", marginTop: "3px" }}>
            <Text style={{ color: "#3370ff", fontSize: "13px", lineHeight: 1.5, flexShrink: 0 }}>•</Text>
            <Text style={{ fontSize: "13px", color: "#334155", lineHeight: 1.55, flex: 1, whiteSpace: "normal" }}>
              {body.replace(/\*\*/g, "").replace(/^\*|\*$/g, "")}
            </Text>
          </View>
        );
      }
      return;
    }

    const isItalicTip = trimmed.startsWith("*") && trimmed.endsWith("*") && !trimmed.startsWith("**");
    const clean = trimmed.replace(/\*\*/g, "").replace(/^\*|\*$/g, "");
    nodes.push(
      <Text
        key={`p_${idx}`}
        style={{
          display: "block",
          fontSize: isItalicTip ? "11.5px" : "13px",
          color: isItalicTip ? "#8f959e" : "#334155",
          lineHeight: 1.55,
          marginTop: "2px",
          whiteSpace: "normal",
          wordBreak: "break-word"
        }}
      >
        {clean}
      </Text>
    );
  });
  return <View className="m-col" style={{ gap: "2px" }}>{nodes}</View>;
}

export default function AiAssistantPage() {
  const router = useRouter();
  const user = useMobileUser();
  const canQueryExports = hasMobilePermission(user, "file:object:query");

  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const initialHandledRef = useRef(false);
  const chatScrollRef = useRef<any>(null);

  // WeChat-style Voice Hold-to-Talk state
  const [voiceMode, setVoiceMode] = useState<boolean>(router.params?.mode === "voice");
  const [holdingVoice, setHoldingVoice] = useState(false);
  const [cancelVoiceHint, setCancelVoiceHint] = useState(false);
  const [liveVoiceText, setLiveVoiceText] = useState("");
  const liveVoiceTextRef = useRef("");
  const cancelVoiceRef = useRef(false);
  const touchStartYRef = useRef(0);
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
  const [expandedCiteKey, setExpandedCiteKey] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: "assistant",
      content:
        "您好，我是天枢 AI 经营助手 2.0。点左下角切换「按住说话，松手直发」，或点「拍照/选图」直接丢一张微信截图、名片或价目表，AI 将自动识别类型并调用实时业务工具为您处理。"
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
            content: res?.answer || "已完成检索，请查看下方业务工具返回摘要。",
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

  // One-Tap Auto-Classify Image Send directly into chat stream
  const handleOneTapAutoImage = useCallback(() => {
    if (process.env.TARO_ENV !== "h5") {
      ui.toast("当前仅在 H5 端支持选图识别");
      return;
    }
    if (sendingRef.current) return;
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
        sendingRef.current = true;
        setSending(true);
        setMessages((prev) => [
          ...prev,
          { role: "user", content: "已发送业务图片，请自动识别内容", imagePreview: dataUrl }
        ]);
        scrollChatToBottom();
        try {
          const res = await mobileApi.extractVisionAi({
            imageBase64: dataUrl,
            mimeType: file.type || "image/png",
            preset: "AUTO"
          });
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: res?.summary || "图片已接收，正在为您整理关键信息。",
              visionCard: res
            }
          ]);
        } catch (err) {
          ui.toast(err instanceof Error ? err.message : "识图请求失败");
          setMessages((prev) => [...prev, { role: "assistant", content: "图片识别请求失败，请稍后重试。" }]);
        } finally {
          sendingRef.current = false;
          setSending(false);
          scrollChatToBottom();
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }, [scrollChatToBottom]);

  // Handle initial query params (?prompt=... / ?mode=voice / ?mode=vision)
  useEffect(() => {
    if (initialHandledRef.current) return;
    initialHandledRef.current = true;
    const rawPrompt = router.params?.prompt;
    if (rawPrompt) {
      const decoded = decodeURIComponent(rawPrompt).trim();
      if (decoded) {
        setSubTab("chat");
        void handleSend(decoded);
        return;
      }
    }
    if (router.params?.mode === "voice") {
      setVoiceMode(true);
    } else if (router.params?.mode === "vision") {
      ui.toast("点右下角「拍图」直接选择截图、名片或价目表");
    }
  }, [router.params?.prompt, router.params?.mode, handleSend]);

  // WeChat-style Hold-to-Talk: start on touch/mouse down, auto-send on release, cancel on swipe up
  const startHoldVoice = useCallback(async (clientY: number) => {
    if (process.env.TARO_ENV !== "h5" || sendingRef.current) return;
    touchStartYRef.current = clientY;
    cancelVoiceRef.current = false;
    liveVoiceTextRef.current = "";
    setCancelVoiceHint(false);
    setLiveVoiceText("");
    setHoldingVoice(true);

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = "zh-CN";
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event: any) => {
          let txt = "";
          for (let i = 0; i < event.results.length; i += 1) {
            txt += event.results[i][0]?.transcript || "";
          }
          liveVoiceTextRef.current = txt.trim();
          setLiveVoiceText(txt.trim());
        };
        rec.onerror = () => {
          // handled on release
        };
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
          if (cancelVoiceRef.current) return;
          const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
          if (blob.size < 200) return;
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const res = await mobileApi.transcribeAudioAi({
                audioBase64: String(reader.result || ""),
                format: "webm",
                sceneHint: "移动端按住说话指令"
              });
              if (res?.success && res.transcript) {
                void handleSend(res.transcript);
              } else {
                ui.toast(res?.message || "未配置云端语音转写，请切键盘输入或使用 Chrome/Safari 语音");
              }
            } catch {
              ui.toast("语音转写暂不可用，请切换键盘输入");
            }
          };
          reader.readAsDataURL(blob);
        };
        mediaRecorderRef.current = mr;
        mr.start();
      } catch {
        setHoldingVoice(false);
        ui.toast("无法访问麦克风，请检查权限或切换键盘输入");
      }
    } else {
      setHoldingVoice(false);
      ui.toast("当前浏览器暂不支持麦克风语音，请切键盘输入");
    }
  }, [handleSend]);

  const moveHoldVoice = useCallback((clientY: number) => {
    if (!holdingVoice) return;
    const swipedUp = touchStartYRef.current - clientY > 55;
    cancelVoiceRef.current = swipedUp;
    setCancelVoiceHint(swipedUp);
  }, [holdingVoice]);

  const endHoldVoice = useCallback(() => {
    if (!holdingVoice) return;
    setHoldingVoice(false);
    const shouldCancel = cancelVoiceRef.current;
    const capturedText = liveVoiceTextRef.current;
    setCancelVoiceHint(false);
    setLiveVoiceText("");

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      if (shouldCancel) {
        ui.toast("已取消语音发送");
        return;
      }
      if (capturedText) {
        void handleSend(capturedText);
      } else {
        // Wait 250ms in case final onresult arrives right after stop()
        setTimeout(() => {
          if (!cancelVoiceRef.current && liveVoiceTextRef.current) {
            void handleSend(liveVoiceTextRef.current);
            liveVoiceTextRef.current = "";
          } else {
            ui.toast("说话时间太短，未识别到内容");
          }
        }, 250);
      }
      return;
    }

    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
      if (shouldCancel) {
        ui.toast("已取消语音发送");
      }
    }
  }, [holdingVoice, handleSend]);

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
                  <Text
                    style={{
                      color: "#334155",
                      maxWidth: "68%",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap"
                    }}
                  >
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

  const renderVisionCard = (vc: MobileVisionExtractResponse) => {
    const entries = Object.entries(vc.extractedFields || {}).filter(
      ([k, v]) => k !== "summary" && k !== "detectedType" && k !== "imageBytes" && k !== "mimeType" && k !== "preset" && String(v || "").trim() !== ""
    );
    return (
      <View
        style={{
          marginTop: "6px",
          padding: "10px",
          borderRadius: "10px",
          backgroundColor: vc.success ? "#f3f7ff" : "#fffbeb",
          border: vc.success ? "0.5px solid rgba(51, 112, 255, 0.2)" : "0.5px solid rgba(245, 158, 11, 0.28)"
        }}
      >
        <View className="m-row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
          <Text style={{ fontSize: "11.5px", fontWeight: 700, color: vc.success ? "#3370ff" : "#d97706" }}>
            {vc.success
              ? `已自动识别 · ${vc.extractedFields?.detectedTypeLabel || "业务资料"}`
              : "未配置视觉大模型密钥"}
          </Text>
          {vc.modelId ? <Text style={{ fontSize: "10.5px", color: "#8f959e" }}>{vc.modelId}</Text> : null}
        </View>
        {entries.length > 0 && (
          <View className="m-col" style={{ gap: "4px", marginBottom: "6px" }}>
            {entries.slice(0, 6).map(([k, v]) => (
              <View key={k} className="m-row" style={{ justifyContent: "space-between", gap: "8px", fontSize: "12px" }}>
                <Text style={{ color: "#646a73", flexShrink: 0 }}>{FIELD_LABELS[k] || k}</Text>
                <Text style={{ color: "#1f2329", fontWeight: 500, textAlign: "right" }}>{String(v)}</Text>
              </View>
            ))}
          </View>
        )}
        <Text style={{ fontSize: "11.5px", color: "#646a73", lineHeight: 1.45, display: "block" }}>
          {vc.guidance}
        </Text>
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
        right={canQueryExports ? <Text onClick={() => void queueExportReport()}>导出报告</Text> : undefined}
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
                    <Image
                      src={m.imagePreview}
                      mode="aspectFit"
                      style={{ maxHeight: "150px", borderRadius: "8px", width: "100%" }}
                    />
                  )}

                  {renderCleanMobileText(m.content, m.role === "user")}

                  {/* Auto-classified Vision Card */}
                  {m.role === "assistant" && m.visionCard ? renderVisionCard(m.visionCard) : null}

                  {/* Mobile inline bar chart */}
                  {m.role === "assistant" && m.chart ? renderMobileChart(m.chart) : null}

                  {/* Clickable RAG Citations */}
                  {m.role === "assistant" && m.citations && m.citations.length > 0 && (
                    <View
                      className="m-col"
                      style={{
                        gap: "4px",
                        marginTop: "4px",
                        paddingTop: "6px",
                        borderTop: "0.5px solid rgba(60,60,67,0.08)"
                      }}
                    >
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
                  <Text style={{ fontSize: "13px" }}>AI 正在实时调度业务工具并整理结论…</Text>
                </View>
              )}
            </View>
          </View>

          {/* WeChat-Style Floating Hold-to-Talk Recording HUD */}
          {holdingVoice && (
            <View
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 990,
                pointerEvents: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <View
                style={{
                  width: "220px",
                  padding: "18px 16px",
                  borderRadius: "18px",
                  backgroundColor: cancelVoiceHint ? "rgba(220, 38, 38, 0.92)" : "rgba(15, 23, 42, 0.86)",
                  color: "#ffffff",
                  textAlign: "center",
                  boxShadow: "0 12px 32px rgba(0,0,0,0.28)"
                }}
              >
                <Text style={{ display: "block", fontSize: "15px", fontWeight: 700 }}>
                  {cancelVoiceHint ? "松开手指，取消发送" : "正在聆听说话…"}
                </Text>
                <Text
                  style={{
                    display: "block",
                    marginTop: "8px",
                    fontSize: "12.5px",
                    color: "rgba(255,255,255,0.9)",
                    minHeight: "34px",
                    lineHeight: 1.45
                  }}
                >
                  {liveVoiceText || (cancelVoiceHint ? "已进入取消区域" : "松开发送 · 上滑取消")}
                </Text>
              </View>
            </View>
          )}

          {/* WeChat-Grade Multimodal Composer (Hold-to-Talk + One-Tap Auto Image) */}
          <View
            className="m-row"
            style={{
              flexShrink: 0,
              backgroundColor: "rgba(255, 255, 255, 0.96)",
              backdropFilter: "blur(20px)",
              borderTop: "0.5px solid rgba(60, 60, 67, 0.09)",
              padding: "9px 12px calc(11px + env(safe-area-inset-bottom))",
              gap: "8px",
              alignItems: "center"
            }}
          >
            {/* Voice / Keyboard Mode Toggle */}
            <View
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "999px",
                backgroundColor: voiceMode ? "#eef4ff" : "#f2f3f5",
                color: voiceMode ? "#3370ff" : "#4e5969",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
              onClick={() => setVoiceMode((v) => !v)}
            >
              <Text style={{ fontSize: "11px", fontWeight: 700 }}>{voiceMode ? "键盘" : "语音"}</Text>
            </View>

            {voiceMode ? (
              <View
                onTouchStart={(e: any) => void startHoldVoice(e?.touches?.[0]?.clientY ?? 0)}
                onTouchMove={(e: any) => moveHoldVoice(e?.touches?.[0]?.clientY ?? 0)}
                onTouchEnd={endHoldVoice}
                onTouchCancel={endHoldVoice}
                {...(process.env.TARO_ENV === "h5" ? {
                  onMouseDown: (e: MouseEvent) => void startHoldVoice(e.clientY),
                  onMouseMove: (e: MouseEvent) => moveHoldVoice(e.clientY),
                  onMouseUp: endHoldVoice
                } : {})}
                style={{
                  flex: 1,
                  height: "38px",
                  borderRadius: "9999px",
                  backgroundColor: holdingVoice ? (cancelVoiceHint ? "#fee2e2" : "#dbeafe") : "#f2f3f5",
                  border: holdingVoice ? "1px solid #3370ff" : "1px solid rgba(60, 60, 67, 0.08)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  userSelect: "none"
                }}
              >
                <Text
                  style={{
                    fontSize: "13.5px",
                    fontWeight: 600,
                    color: holdingVoice ? (cancelVoiceHint ? "#dc2626" : "#3370ff") : "#1f2329"
                  }}
                >
                  {holdingVoice ? (cancelVoiceHint ? "松开取消" : "松开 直接发送") : "按住 说话"}
                </Text>
              </View>
            ) : (
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: "38px",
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
                    height: "36px",
                    fontSize: "13.5px",
                    color: "#1f2329",
                    backgroundColor: "transparent",
                    border: "none"
                  }}
                  value={question}
                  onInput={(e) => setQuestion(e.detail.value)}
                  onConfirm={() => void handleSend()}
                  placeholder="问数据、查审批或一句话下指令…"
                />
              </View>
            )}

            {/* One-Tap Auto-Classify Image Button */}
            <View
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "999px",
                backgroundColor: "#f2f3f5",
                color: "#4e5969",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
              onClick={handleOneTapAutoImage}
            >
              <Text style={{ fontSize: "11px", fontWeight: 700 }}>拍图</Text>
            </View>

            {!voiceMode && (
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
            )}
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
