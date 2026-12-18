import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Text, Textarea, View } from "@tarojs/components";
import { reGet, rePost, reUploadFile } from "@/utils/re-queues";
import { ReMobileCallDeepModal } from "./ReMobileCallDeepModal";
import { ReMobileCustomerAudioHub } from "./ReMobileCustomerAudioHub";
import "./mobile-extra-c.scss";

export interface ReMobileCustomerCommPanelProps {
  opportunityId: number;
  customerName?: string;
  onSynced?: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  EC_SYNC: "EC双推",
  WORKPHONE_WEBHOOK: "定制机",
  WECOM_ARCHIVE: "企微存档",
  APP_LOCAL_UPLOAD: "工作机App",
  APP_IMPORT: "微信归档",
  APP_SCREENSHOT_OCR: "截图识图",
  WECHAT_SCREENSHOT_OCR: "截图识图",
  CLOUD_AXB: "隐私外呼"
};

function sceneLabel(s?: string): string {
  if (s === "VISIT_ONSITE") return "🏠 现场带看";
  if (s === "NEGOTIATION") return "🤝 案场谈单";
  return "📞 电话外呼";
}

function fmtDuration(sec: number): string {
  const n = Number(sec || 0);
  if (n <= 0) return "0秒";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function fmtTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 19);
}

function resolveAudioUrl(url?: string): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (process.env.TARO_ENV === "h5") return url;
  const origin = String(process.env.TARO_APP_API_ORIGIN || "http://127.0.0.1:18082").replace(/\/+$/, "");
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function ReMobileCustomerCommPanel({
  opportunityId,
  customerName,
  onSynced
}: ReMobileCustomerCommPanelProps) {
  const [deepVisible, setDeepVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [subTab, setSubTab] = useState<"synthesis" | "wechat" | "calls">("synthesis");
  const [timeline, setTimeline] = useState<any>(null);

  const [showImportForm, setShowImportForm] = useState(false);
  const [rawChatText, setRawChatText] = useState("");
  const [importSaving, setImportSaving] = useState(false);
  const [ocrUploading, setOcrUploading] = useState(false);

  const [showQuickCallForm, setShowQuickCallForm] = useState(false);
  const [callSaving, setCallSaving] = useState(false);
  const [callForm, setCallForm] = useState({
    sceneType: "CALL",
    projectName: "",
    durationSec: "85",
    direction: "OUTBOUND",
    transcriptText: ""
  });
  const [sceneFilter, setSceneFilter] = useState<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");

  const [playingCallId, setPlayingCallId] = useState<number | null>(null);
  const audioCtxRef = useRef<Taro.InnerAudioContext | null>(null);

  const stopAudio = useCallback(() => {
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.stop();
        audioCtxRef.current.destroy();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    setPlayingCallId(null);
  }, []);

  useEffect(() => () => stopAudio(), [stopAudio]);

  const loadData = useCallback(async () => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      setTimeline(await reGet<any>(`workphone/opportunities/${opportunityId}/timeline`));
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "读取留痕失败", icon: "none" });
    } finally {
      setLoading(false);
    }
  }, [opportunityId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredCalls = useMemo(() => {
    const list = timeline?.calls || [];
    if (sceneFilter === "ALL") return list;
    return list.filter((c: any) => (c.sceneType || "CALL") === sceneFilter);
  }, [timeline, sceneFilter]);

  const totalDurationLabel = useMemo(() => fmtDuration(timeline?.totalDurationSec || 0), [timeline]);

  const togglePlay = (call: any) => {
    if (playingCallId === call.id) {
      stopAudio();
      return;
    }
    stopAudio();
    const src = resolveAudioUrl(call.recordingUrl);
    if (!src) return;
    const ctx = Taro.createInnerAudioContext();
    ctx.src = src;
    audioCtxRef.current = ctx;
    setPlayingCallId(call.id);
    ctx.onEnded(() => stopAudio());
    ctx.onError(() => {
      stopAudio();
      void Taro.showToast({ title: "音频加载失败", icon: "none" });
    });
    ctx.play();
  };

  const handleEcSync = async () => {
    setSyncing(true);
    try {
      const res: any = await rePost("workphone/ec/sync", {
        opportunityId,
        scenario: "STANDARD"
      });
      void Taro.showToast({ title: res?.message || "已同步EC最新记录", icon: "none" });
      await loadData();
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "同步失败", icon: "none" });
    } finally {
      setSyncing(false);
    }
  };

  const uploadWechatScreenshotMobile = () => {
    void Taro.chooseImage({
      count: 1,
      sizeType: ["compressed", "original"],
      sourceType: ["album", "camera"],
      success: async (pick) => {
        const filePath = pick.tempFilePaths?.[0];
        if (!filePath) return;
        setOcrUploading(true);
        void Taro.showLoading({ title: "AI 正在识图解析微信…" });
        try {
          const rows = await reUploadFile<any[]>("workphone/wechat/upload-screenshot", filePath, {
            opportunityId: String(opportunityId),
            ...(customerName ? { customerName } : {})
          });
          void Taro.showToast({ title: `已识图归档 ${Array.isArray(rows) ? rows.length : 1} 条微信`, icon: "success" });
          setShowImportForm(false);
          setSubTab("wechat");
          await loadData();
          onSynced?.();
        } catch (e: any) {
          void Taro.showToast({ title: e?.message || "微信截图识图失败", icon: "none" });
        } finally {
          Taro.hideLoading();
          setOcrUploading(false);
        }
      }
    });
  };

  const submitBatchWechat = async () => {
    if (!rawChatText.trim()) {
      void Taro.showToast({ title: "请粘贴微信对话内容", icon: "none" });
      return;
    }
    setImportSaving(true);
    try {
      await rePost("workphone/wechat/import-batch", {
        opportunityId,
        rawChatText,
        sourceChannel: "APP_IMPORT"
      });
      void Taro.showToast({ title: "微信记录已归档", icon: "success" });
      setRawChatText("");
      setShowImportForm(false);
      setSubTab("wechat");
      await loadData();
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "归档失败", icon: "none" });
    } finally {
      setImportSaving(false);
    }
  };

  const submitWorkphoneCall = async () => {
    setCallSaving(true);
    try {
      await rePost("workphone/calls", {
        opportunityId,
        sceneType: callForm.sceneType,
        projectName: callForm.projectName.trim() || undefined,
        customerName,
        durationSec: Math.max(1, Number(callForm.durationSec) || 65),
        direction: callForm.direction,
        connectStatus: "CONNECTED",
        transcriptText: callForm.transcriptText.trim() || undefined,
        sourceChannel: "APP_LOCAL_UPLOAD"
      });
      void Taro.showToast({ title: "全场景录音已上报归档", icon: "success" });
      setCallForm((p) => ({ ...p, transcriptText: "" }));
      setShowQuickCallForm(false);
      setSubTab("calls");
      await loadData();
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "上报失败", icon: "none" });
    } finally {
      setCallSaving(false);
    }
  };

  return (
    <View className="m-comm-box">
      <View className="m-comm-kpis">
        <View className="m-kpi">
          <Text className="k-label">通话 / 有效</Text>
          <Text className="k-val">
            {timeline?.totalCalls ?? 0} / {timeline?.validCalls ?? 0}
          </Text>
        </View>
        <View className="m-kpi">
          <Text className="k-label">累计真实通时</Text>
          <Text className="k-val">{totalDurationLabel}</Text>
        </View>
        <View className="m-kpi">
          <Text className="k-label">微信存档</Text>
          <Text className="k-val">{timeline?.totalWechatMsgs ?? 0} 条</Text>
        </View>
        <View className="m-kpi">
          <Text className="k-label">飞单预警</Text>
          <Text className={`k-val${(timeline?.riskCount || 0) > 0 ? " danger" : ""}`}>
            {timeline?.riskCount ?? 0}
          </Text>
        </View>
      </View>

      <View className="m-comm-actions">
        <Button size="mini" className="m-btn primary" disabled={syncing} onClick={() => void handleEcSync()}>
          {syncing ? "同步中…" : "EC双推同步"}
        </Button>
        <Button size="mini" className="m-btn soft" onClick={() => setShowQuickCallForm((v) => !v)}>
          {showQuickCallForm ? "收起录音上报" : "+电话/带看/谈单录音"}
        </Button>
        <Button size="mini" className="m-btn soft" onClick={() => setShowImportForm((v) => !v)}>
          {showImportForm ? "收起微信导入" : "+微信截图/文本"}
        </Button>
      </View>

      {showQuickCallForm && (
        <View className="m-inline-form">
          <Text className="f-title">全场景录音上报（支持电话外呼 / 现场带看 / 案场谈单）</Text>
          <View className="m-comm-actions">
            {[
              ["CALL", "📞 电话外呼"],
              ["VISIT_ONSITE", "🏠 现场带看"],
              ["NEGOTIATION", "🤝 案场谈单"]
            ].map(([k, lbl]) => (
              <Button
                key={k}
                size="mini"
                className={`m-btn ${callForm.sceneType === k ? "primary" : "soft"}`}
                onClick={() => setCallForm((p) => ({ ...p, sceneType: k }))}
              >
                {lbl}
              </Button>
            ))}
          </View>
          <View className="f-row">
            <Text>录音秒数：</Text>
            <Input
              value={callForm.durationSec}
              onInput={(e) => setCallForm((p) => ({ ...p, durationSec: e.detail.value }))}
              type="number"
              className="m-inp"
              placeholder="如 360"
            />
            {callForm.sceneType !== "CALL" && (
              <Input
                value={callForm.projectName}
                onInput={(e) => setCallForm((p) => ({ ...p, projectName: e.detail.value }))}
                className="m-inp"
                style={{ flex: 1 }}
                placeholder="涉及楼盘(如中海寰宇)"
              />
            )}
          </View>
          <Textarea
            value={callForm.transcriptText}
            onInput={(e) => setCallForm((p) => ({ ...p, transcriptText: e.detail.value }))}
            className="m-area"
            placeholder="选填：输入语音转写（带看/谈单支持【顾问】【太太】【先生】多角色识别）"
          />
          <Button className="m-submit" disabled={callSaving} onClick={() => void submitWorkphoneCall()}>
            {callSaving ? "上传归档中…" : "立即上报录音并触发 AI 剖析"}
          </Button>
        </View>
      )}

      {showImportForm && (
        <View className="m-inline-form">
          <Text className="f-title">导入微信聊天记录（推荐直接上传聊天截图，AI 自动区分客户与顾问）</Text>
          <Button
            className="m-submit"
            style={{ background: "#2563eb" }}
            disabled={ocrUploading}
            onClick={uploadWechatScreenshotMobile}
          >
            {ocrUploading ? "AI 识图解析中…" : "选择微信聊天截图（AI 自动识图）"}
          </Button>
          <Text className="f-title" style={{ marginTop: "4px", color: "#64748b" }}>
            或粘贴合并转发文本：
          </Text>
          <Textarea
            value={rawChatText}
            onInput={(e) => setRawChatText(e.detail.value)}
            className="m-area"
            placeholder={"客户：周六上午能看125平样板间吗？\n顾问：可以，我提前给您办好报备锁客！"}
          />
          <Button className="m-submit" disabled={importSaving} onClick={() => void submitBatchWechat()}>
            {importSaving ? "解析中…" : "解析文本归档至客户微信流"}
          </Button>
        </View>
      )}

      {(timeline?.riskCount || 0) > 0 && (
        <View className="m-risk-banner">
          🚨 检测到该客户存在疑似私单 / 返佣敏感词或撤回违规消息，系统已强制留底！
        </View>
      )}

      <View className="m-subtabs">
        <Button className={`m-stab${subTab === "synthesis" ? " active" : ""}`} onClick={() => setSubTab("synthesis")}>
          🧠 合并研判
        </Button>
        <Button className={`m-stab${subTab === "wechat" ? " active" : ""}`} onClick={() => setSubTab("wechat")}>
          微信 ({timeline?.wechatMessages?.length || 0})
        </Button>
        <Button className={`m-stab${subTab === "calls" ? " active" : ""}`} onClick={() => setSubTab("calls")}>
          录音 ({timeline?.calls?.length || 0})
        </Button>
      </View>

      {subTab === "synthesis" ? (
        <ReMobileCustomerAudioHub opportunityId={opportunityId} />
      ) : loading ? (
        <View className="m-empty">正在读取通话与微信留痕…</View>
      ) : subTab === "wechat" ? (
        <View className="m-wx-box">
          {!timeline?.wechatMessages?.length && <View className="m-empty">暂无微信会话存档消息</View>}
          {(timeline?.wechatMessages || []).map((msg: any) => (
            <View
              key={msg.id}
              className={`m-wx-item ${msg.senderRole === "ADVISOR" ? "is-adv" : "is-cust"}${msg.riskFlag ? " is-risk" : ""}`}
            >
              <View className="m-wx-head">
                <Text>
                  {msg.senderRole === "ADVISOR"
                    ? `顾问·${msg.advisorName}`
                    : `客户·${msg.customerWechatNick || msg.customerName}`}
                </Text>
                <Text className="m-tag">{SOURCE_LABELS[msg.sourceChannel] || msg.sourceChannel}</Text>
                {msg.recalled && <Text className="m-tag warn">已撤回·留底</Text>}
                <Text>{fmtTime(msg.sentAt).slice(5, 16)}</Text>
              </View>
              <View className={`m-wx-bubble${msg.recalled ? " recalled" : ""}`}>
                <Text>{msg.contentText}</Text>
                {msg.riskFlag && <View className="m-wx-risk">⚠️ {msg.riskReason}</View>}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View className="m-calls-box">
          <View className="m-comm-actions">
            {(
              [
                ["ALL", "全部"],
                ["CALL", "📞 电话"],
                ["VISIT_ONSITE", "🏠 现场带看"],
                ["NEGOTIATION", "🤝 案场谈单"]
              ] as const
            ).map(([k, lbl]) => (
              <Button
                key={k}
                size="mini"
                className={`m-btn ${sceneFilter === k ? "primary" : "soft"}`}
                onClick={() => setSceneFilter(k)}
              >
                {lbl}
              </Button>
            ))}
          </View>
          {!filteredCalls.length && <View className="m-empty">暂无该场景下的录音记录</View>}
          {filteredCalls.map((call: any) => (
            <View key={call.id} className={`m-call-card${call.riskFlag ? " is-risk" : ""}`}>
              <View className="m-call-top">
                <Text
                  className={`m-tag${call.sceneType === "NEGOTIATION" ? " warn" : call.sceneType === "VISIT_ONSITE" ? " ok" : ""}`}
                >
                  {sceneLabel(call.sceneType)}
                </Text>
                {call.projectName && <Text className="m-tag">{call.projectName}</Text>}
                <Text className={`m-tag${call.validCall ? " ok" : ""}`}>{fmtDuration(call.durationSec)}</Text>
                <Text className="m-time">{fmtTime(call.startedAt).slice(5, 16)}</Text>
              </View>
              <Text className="m-call-who">
                {call.advisorName} ↔ {call.customerName} ({call.customerPhoneMasked})
              </Text>
              <View style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <Button size="mini" className="m-btn primary" onClick={() => togglePlay(call)}>
                  {playingCallId === call.id
                    ? "⏹ 停止回听录音"
                    : `▶ 在线播放通话录音 (${fmtDuration(call.durationSec)})`}
                </Button>
                <Button
                  size="mini"
                  className="m-btn soft"
                  onClick={() => {
                    setDeepCallId(call.id);
                    setDeepVisible(true);
                  }}
                >
                  🎯 AI双向解剖
                </Button>
              </View>
              {call.aiSummary && <Text className="m-ai-sum">🤖 {call.aiSummary}</Text>}
              {call.riskFlag && <Text className="m-wx-risk">🚨 {call.riskReason}</Text>}
              {call.transcriptText && <Text className="m-trans">{call.transcriptText}</Text>}
            </View>
          ))}
        </View>
      )}

      <ReMobileCallDeepModal
        visible={deepVisible}
        onUpdateVisible={setDeepVisible}
        callId={deepCallId}
      />
    </View>
  );
}

export default ReMobileCustomerCommPanel;
