import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Text, Textarea, View } from "@tarojs/components";
import { reGet, rePost, reUploadBlob, reUploadFile } from "@/utils/re-queues";
import { resolveMobileFileUrl } from "../../services/request";
import { ReMobileCallDeepModal } from "./ReMobileCallDeepModal";
import { ReMobileCustomerAudioHub } from "./ReMobileCustomerAudioHub";
import "./mobile-extra-c.scss";

export interface ReMobileCustomerCommPanelProps {
  opportunityId: number;
  customerName?: string;
  defaultProjectName?: string;
  onSynced?: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  EC_SYNC: "企微/通话同步",
  WORKPHONE_WEBHOOK: "工作手机",
  WECOM_ARCHIVE: "企微存档",
  APP_LOCAL_UPLOAD: "移动端上传",
  APP_IMPORT: "微信归档",
  APP_SCREENSHOT_OCR: "截图识图",
  WECHAT_SCREENSHOT_OCR: "截图识图",
  CLOUD_AXB: "隐私外呼"
};

const SCENE_OPTIONS: Array<{ key: "CALL" | "VISIT_ONSITE" | "NEGOTIATION"; label: string }> = [
  { key: "CALL", label: "电话外呼" },
  { key: "VISIT_ONSITE", label: "现场带看" },
  { key: "NEGOTIATION", label: "案场谈单" }
];

function sceneLabel(s?: string): string {
  if (s === "VISIT_ONSITE") return "现场带看";
  if (s === "NEGOTIATION") return "案场谈单";
  return "电话外呼";
}

function fmtDuration(sec: number): string {
  const n = Math.max(0, Math.round(Number(sec || 0)));
  if (n <= 0) return "0秒";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function fmtTimer(sec: number): string {
  const n = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(n / 60)).padStart(2, "0");
  const s = String(n % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function fmtTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(0, 19);
}

function probeAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || typeof Audio === "undefined") {
      resolve(0);
      return;
    }
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (val: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0 ? Math.round(val) : 0);
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(0);
    audio.src = url;
  });
}

export function ReMobileCustomerCommPanel({
  opportunityId,
  customerName,
  defaultProjectName,
  onSynced
}: ReMobileCustomerCommPanelProps) {
  const [deepVisible, setDeepVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [subTab, setSubTab] = useState<"synthesis" | "wechat" | "calls">("synthesis");
  const [timeline, setTimeline] = useState<any>(null);

  // 互斥的采集面板：同一时刻仅展开一个，避免双表单堆叠打架
  const [activePanel, setActivePanel] = useState<"none" | "audio" | "wechat">("none");

  // 微信导入状态（优先截图 AI 识图，文本粘贴折叠为次级选项）
  const [showTextWechat, setShowTextWechat] = useState(false);
  const [rawChatText, setRawChatText] = useState("");
  const [importSaving, setImportSaving] = useState(false);
  const [ocrUploading, setOcrUploading] = useState(false);

  // 真实录音采集 / 本地音频文件上传状态
  const [sceneType, setSceneType] = useState<"CALL" | "VISIT_ONSITE" | "NEGOTIATION">("VISIT_ONSITE");
  const [projectName, setProjectName] = useState(defaultProjectName || "");
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [pickedAudio, setPickedAudio] = useState<{ blob: Blob; filename: string; durationSec: number } | null>(null);
  const [audioUploading, setAudioUploading] = useState(false);

  // 无录音文件时的文字纪要补录（默认折叠，不再把“录音秒数: 85”怼到用户面前）
  const [showManualNote, setShowManualNote] = useState(false);
  const [manualTranscript, setManualTranscript] = useState("");
  const [manualSaving, setManualSaving] = useState(false);

  const [sceneFilter, setSceneFilter] = useState<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");

  const [playingCallId, setPlayingCallId] = useState<number | null>(null);
  const audioCtxRef = useRef<Taro.InnerAudioContext | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);

  useEffect(() => {
    if (defaultProjectName && !projectName) {
      setProjectName(defaultProjectName);
    }
  }, [defaultProjectName, projectName]);

  const stopRecordingResources = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecording(false);
  }, []);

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

  useEffect(
    () => () => {
      stopAudio();
      stopRecordingResources();
    },
    [stopAudio, stopRecordingResources]
  );

  const loadData = useCallback(async () => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      setTimeline(await reGet<any>(`workphone/opportunities/${opportunityId}/timeline`));
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "读取沟通留痕失败", icon: "none" });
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
    const src = resolveMobileFileUrl(call.recordingUrl);
    if (!src) {
      void Taro.showToast({ title: "该记录为文字纪要，暂无原始音频", icon: "none" });
      return;
    }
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

  const handleSyncComm = async () => {
    setSyncing(true);
    try {
      const res: any = await rePost("workphone/ec/sync", {
        opportunityId,
        scenario: "STANDARD"
      });
      void Taro.showToast({ title: res?.message || "已同步最新企微与通话记录", icon: "none" });
      await loadData();
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "同步失败", icon: "none" });
    } finally {
      setSyncing(false);
    }
  };

  const startLiveRecording = async () => {
    if (process.env.TARO_ENV !== "h5" || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      void Taro.showToast({ title: "当前环境不支持麦克风直录，请选择本地音频文件上传", icon: "none" });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      mediaChunksRef.current = [];
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setPickedAudio(null);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const elapsed = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const ext = (recorder.mimeType || "").includes("mp4") ? "m4a" : "webm";
        const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        setPickedAudio({
          blob,
          filename: `recording_${sceneType.toLowerCase()}_${ts}.${ext}`,
          durationSec: elapsed
        });
        stopRecordingResources();
      };

      recorder.start();
      setRecording(true);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(Math.max(0, Math.floor((Date.now() - recordStartRef.current) / 1000)));
      }, 500);
    } catch {
      stopRecordingResources();
      void Taro.showToast({ title: "未获得麦克风权限，可改用「上传录音文件」", icon: "none" });
    }
  };

  const stopLiveRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopRecordingResources();
    }
  };

  const pickLocalAudioFile = () => {
    if (typeof document === "undefined") {
      void Taro.showToast({ title: "请在 H5 移动端选择本地音频文件", icon: "none" });
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,.mp3,.wav,.m4a,.amr,.ogg,.webm,.aac";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const detectedSec = await probeAudioDuration(file);
      setPickedAudio({
        blob: file,
        filename: file.name || "audio.mp3",
        durationSec: detectedSec > 0 ? detectedSec : 60
      });
    };
    input.click();
  };

  const uploadPickedAudio = async () => {
    if (!pickedAudio) {
      void Taro.showToast({ title: "请先录制或选择音频文件", icon: "none" });
      return;
    }
    setAudioUploading(true);
    void Taro.showLoading({ title: "上传录音并 AI 转写剖析中…" });
    try {
      await reUploadBlob("workphone/calls/upload-audio", pickedAudio.blob, pickedAudio.filename, {
        opportunityId: String(opportunityId),
        sceneType,
        direction: "OUTBOUND",
        durationSec: String(Math.max(1, pickedAudio.durationSec)),
        ...(customerName ? { customerName } : {}),
        ...(sceneType !== "CALL" && projectName.trim() ? { projectName: projectName.trim() } : {})
      });
      void Taro.showToast({ title: "录音已上传并完成 AI 剖析", icon: "success" });
      setPickedAudio(null);
      setActivePanel("none");
      setSubTab("calls");
      await loadData();
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "录音上传失败", icon: "none" });
    } finally {
      Taro.hideLoading();
      setAudioUploading(false);
    }
  };

  const submitManualTranscriptNote = async () => {
    const clean = manualTranscript.trim();
    if (!clean) {
      void Taro.showToast({ title: "请输入本次沟通的文字纪要", icon: "none" });
      return;
    }
    setManualSaving(true);
    try {
      const estimatedSec = Math.max(15, Math.min(3600, Math.round(clean.length * 0.45)));
      await rePost("workphone/calls", {
        opportunityId,
        sceneType,
        projectName: sceneType !== "CALL" ? projectName.trim() || undefined : undefined,
        customerName,
        durationSec: estimatedSec,
        direction: "OUTBOUND",
        connectStatus: "CONNECTED",
        transcriptText: clean,
        sourceChannel: "APP_LOCAL_UPLOAD"
      });
      void Taro.showToast({ title: "文字纪要已归档并触发 AI 分析", icon: "success" });
      setManualTranscript("");
      setShowManualNote(false);
      setActivePanel("none");
      setSubTab("calls");
      await loadData();
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "提交失败", icon: "none" });
    } finally {
      setManualSaving(false);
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
          setActivePanel("none");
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
      setShowTextWechat(false);
      setActivePanel("none");
      setSubTab("wechat");
      await loadData();
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "归档失败", icon: "none" });
    } finally {
      setImportSaving(false);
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

      {/* 清晰互斥的采集与同步操作栏 */}
      <View className="m-comm-toolbar">
        <Button
          size="mini"
          className={`m-btn ${activePanel === "audio" ? "primary" : "soft"}`}
          onClick={() => setActivePanel((p) => (p === "audio" ? "none" : "audio"))}
        >
          {activePanel === "audio" ? "收起录音" : "录制 / 上传录音"}
        </Button>
        <Button
          size="mini"
          className={`m-btn ${activePanel === "wechat" ? "primary" : "soft"}`}
          onClick={() => setActivePanel((p) => (p === "wechat" ? "none" : "wechat"))}
        >
          {activePanel === "wechat" ? "收起导入" : "导入微信"}
        </Button>
        <Button
          size="mini"
          className="m-btn ghost"
          disabled={syncing ? true : undefined}
          onClick={() => void handleSyncComm()}
        >
          {syncing ? "同步中…" : "同步企微/通话"}
        </Button>
      </View>

      {/* 面板 1：真实录音 + 本地音频文件上传（文字补录折叠为次级兜底） */}
      {activePanel === "audio" && (
        <View className="m-inline-form">
          <View className="m-form-head">
            <Text className="f-title">录音采集与上传</Text>
            <Text className="f-sub">上传后自动语音转写并触发 AI 复盘分析</Text>
          </View>

          <View className="m-scene-seg">
            {SCENE_OPTIONS.map((opt) => (
              <Button
                key={opt.key}
                className={`m-scene-seg-btn${sceneType === opt.key ? " active" : ""}`}
                onClick={() => setSceneType(opt.key)}
              >
                {opt.label}
              </Button>
            ))}
          </View>

          {sceneType !== "CALL" && (
            <View className="m-form-inline-field">
              <Text className="m-form-field-key">涉及楼盘</Text>
              <Input
                value={projectName}
                onInput={(e) => setProjectName(e.detail.value)}
                className="m-form-field-inp"
                placeholder="输入本次带看/谈单楼盘（选填）"
              />
            </View>
          )}

          {/* 核心路径：现场录音 或 上传本地音频文件 */}
          <View className="m-audio-capture-grid">
            <Button
              className={`m-capture-btn${recording ? " is-recording" : ""}`}
              onClick={() => (recording ? stopLiveRecording() : void startLiveRecording())}
            >
              <Text className="m-capture-title">{recording ? `停止录音 · ${fmtTimer(recordSeconds)}` : "现场开始录音"}</Text>
              <Text className="m-capture-sub">{recording ? "录音中，点击结束并生成音频" : "使用手机麦克风实时录"}</Text>
            </Button>
            <Button
              className="m-capture-btn"
              disabled={recording ? true : undefined}
              onClick={pickLocalAudioFile}
            >
              <Text className="m-capture-title">上传录音文件</Text>
              <Text className="m-capture-sub">支持 mp3 / m4a / wav</Text>
            </Button>
          </View>

          {pickedAudio && (
            <View className="m-picked-audio-bar">
              <View className="m-picked-audio-info">
                <Text className="m-picked-audio-name">{pickedAudio.filename}</Text>
                <Text className="m-picked-audio-meta">时长约 {fmtDuration(pickedAudio.durationSec)}</Text>
              </View>
              <Text className="m-picked-audio-clear" onClick={() => setPickedAudio(null)}>
                移除
              </Text>
            </View>
          )}

          {pickedAudio && (
            <Button
              className="m-submit"
              disabled={audioUploading ? true : undefined}
              onClick={() => void uploadPickedAudio()}
            >
              {audioUploading ? "上传并 AI 转写中…" : "上传录音并触发 AI 剖析"}
            </Button>
          )}

          {/* 次级兜底：无音频文件时折叠展开文字纪要补录 */}
          <View className="m-manual-toggle" onClick={() => setShowManualNote((v) => !v)}>
            <Text>{showManualNote ? "收起文字纪要补录" : "暂无录音文件？改用文字纪要补录"}</Text>
          </View>

          {showManualNote && (
            <View className="m-manual-box">
              <Textarea
                value={manualTranscript}
                onInput={(e) => setManualTranscript(e.detail.value)}
                className="m-area"
                placeholder="输入本次通话/带看/谈单对话纪要（支持【顾问】【客户】多角色）"
              />
              <Button
                className="m-submit soft"
                disabled={manualSaving ? true : undefined}
                onClick={() => void submitManualTranscriptNote()}
              >
                {manualSaving ? "归档分析中…" : "提交文字纪要并 AI 剖析"}
              </Button>
            </View>
          )}
        </View>
      )}

      {/* 面板 2：微信记录导入（截图 AI 识图为主，文本折叠为辅） */}
      {activePanel === "wechat" && (
        <View className="m-inline-form">
          <View className="m-form-head">
            <Text className="f-title">导入微信沟通记录</Text>
            <Text className="f-sub">推荐直接上传聊天截图，AI 自动识别客户与顾问发言</Text>
          </View>
          <Button
            className="m-submit"
            disabled={ocrUploading ? true : undefined}
            onClick={uploadWechatScreenshotMobile}
          >
            {ocrUploading ? "AI 识图解析中…" : "选择微信聊天截图（AI 自动识图）"}
          </Button>
          <View className="m-manual-toggle" onClick={() => setShowTextWechat((v) => !v)}>
            <Text>{showTextWechat ? "收起文本粘贴" : "或粘贴合并转发聊天文本"}</Text>
          </View>
          {showTextWechat && (
            <View className="m-manual-box">
              <Textarea
                value={rawChatText}
                onInput={(e) => setRawChatText(e.detail.value)}
                className="m-area"
                placeholder={"客户：周六上午能看125平样板间吗？\n顾问：可以，我提前给您办好报备锁客！"}
              />
              <Button
                className="m-submit soft"
                disabled={importSaving ? true : undefined}
                onClick={() => void submitBatchWechat()}
              >
                {importSaving ? "解析归档中…" : "解析文本并归档"}
              </Button>
            </View>
          )}
        </View>
      )}

      {(timeline?.riskCount || 0) > 0 && (
        <View className="m-risk-banner">
          检测到该客户存在疑似私单、返佣敏感词或撤回违规消息，系统已留底存证。
        </View>
      )}

      <View className="m-subtabs">
        <Button className={`m-stab${subTab === "synthesis" ? " active" : ""}`} onClick={() => setSubTab("synthesis")}>
          合并研判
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
          {!timeline?.wechatMessages?.length && (
            <View className="m-empty-action">
              <Text className="m-empty-text">暂无微信会话存档消息</Text>
              <Button
                size="mini"
                className="m-btn soft"
                onClick={() => setActivePanel("wechat")}
              >
                上传微信聊天截图
              </Button>
            </View>
          )}
          {(timeline?.wechatMessages || []).map((msg: any) => (
            <View
              key={msg.id}
              className={`m-wx-item ${msg.senderRole === "ADVISOR" ? "is-adv" : "is-cust"}${msg.riskFlag ? " is-risk" : ""}`}
            >
              <View className="m-wx-head">
                <Text>
                  {msg.senderRole === "ADVISOR"
                    ? `顾问 · ${msg.advisorName}`
                    : `客户 · ${msg.customerWechatNick || msg.customerName}`}
                </Text>
                <Text className="m-tag">{SOURCE_LABELS[msg.sourceChannel] || msg.sourceChannel}</Text>
                {msg.recalled && <Text className="m-tag warn">已撤回留底</Text>}
                <Text>{fmtTime(msg.sentAt).slice(5, 16)}</Text>
              </View>
              <View className={`m-wx-bubble${msg.recalled ? " recalled" : ""}`}>
                <Text>{msg.contentText}</Text>
                {msg.riskFlag && <View className="m-wx-risk">风控预警：{msg.riskReason}</View>}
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
                ["CALL", "电话"],
                ["VISIT_ONSITE", "现场带看"],
                ["NEGOTIATION", "案场谈单"]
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
          {!filteredCalls.length && (
            <View className="m-empty-action">
              <Text className="m-empty-text">暂无该场景下的录音记录</Text>
              <Button size="mini" className="m-btn soft" onClick={() => setActivePanel("audio")}>
                去录制 / 上传录音
              </Button>
            </View>
          )}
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
                {call.advisorName} · {call.customerName}
                {call.customerPhoneMasked ? `（${call.customerPhoneMasked}）` : ""}
              </Text>
              <View className="m-comm-actions">
                <Button size="mini" className="m-btn primary" onClick={() => togglePlay(call)}>
                  {playingCallId === call.id
                    ? "停止播放"
                    : `播放录音 (${fmtDuration(call.durationSec)})`}
                </Button>
                <Button
                  size="mini"
                  className="m-btn soft"
                  onClick={() => {
                    setDeepCallId(call.id);
                    setDeepVisible(true);
                  }}
                >
                  AI 复盘剖析
                </Button>
              </View>
              {call.aiSummary && <Text className="m-ai-sum">AI 摘要：{call.aiSummary}</Text>}
              {call.riskFlag && <Text className="m-wx-risk">风控预警：{call.riskReason}</Text>}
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
