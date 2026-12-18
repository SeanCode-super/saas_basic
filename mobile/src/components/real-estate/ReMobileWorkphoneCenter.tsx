import { useCallback, useEffect, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Text, Textarea, View } from "@tarojs/components";
import { hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import { reGet, rePost, reUploadFile } from "@/utils/re-queues";
import { ReMobileCallDeepModal } from "./ReMobileCallDeepModal";
import "./mobile-extra-b.scss";

export interface ReMobileWorkphoneCenterProps {
  initialMode?: "recordings" | "integrations";
}

const SOURCE_LABELS: Record<string, string> = {
  EC_SYNC: "EC双推",
  WORKPHONE_WEBHOOK: "定制工作机",
  WECOM_ARCHIVE: "企微存档",
  APP_LOCAL_UPLOAD: "工作机App直传",
  APP_IMPORT: "微信归档",
  APP_SCREENSHOT_OCR: "微信截图识图",
  WECHAT_SCREENSHOT_OCR: "微信截图识图",
  CLOUD_AXB: "隐私号外呼"
};

function fmtDuration(sec: number): string {
  const n = Number(sec || 0);
  if (n <= 0) return "0秒";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function fmtTime(val?: string): string {
  if (!val) return "-";
  return String(val).replace("T", " ").slice(5, 19);
}

function resolveAudioUrl(url?: string): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (process.env.TARO_ENV === "h5") return url;
  const origin = String(process.env.TARO_APP_API_ORIGIN || "http://127.0.0.1:18082").replace(/\/+$/, "");
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function ReMobileWorkphoneCenter({ initialMode }: ReMobileWorkphoneCenterProps) {
  const isCompanyAdmin = hasReAction("governance");
  const [activeTab, setActiveTab] = useState<"calls" | "wechat" | "devices" | "config">(
    initialMode === "integrations" && isCompanyAdmin ? "config" : "calls"
  );
  const [deepVisible, setDeepVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);

  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [callFilter, setCallFilter] = useState("ALL");
  const [callSceneFilter, setCallSceneFilter] = useState("ALL");
  const [callData, setCallData] = useState<any>(null);
  const [wxFilter, setWxFilter] = useState("ALL");
  const [wxData, setWxData] = useState<any>(null);
  const [devices, setDevices] = useState<any[]>([]);
  const [config, setConfig] = useState<any>(null);

  const [showQuickUpload, setShowQuickUpload] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const [ocrUploading, setOcrUploading] = useState(false);
  const [quickForm, setQuickForm] = useState({
    customerName: "",
    sceneType: "CALL",
    projectName: "",
    durationSec: "120",
    transcriptText: ""
  });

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

  const loadAll = useCallback(
    async (overrides?: { callFilter?: string; callSceneFilter?: string; wxFilter?: string }) => {
      const cf = overrides?.callFilter ?? callFilter;
      const csf = overrides?.callSceneFilter ?? callSceneFilter;
      const wf = overrides?.wxFilter ?? wxFilter;
      setLoading(true);
      try {
        const [cRes, wRes, dRes, cfgRes] = await Promise.all([
          reGet<any>("workphone/calls/paged", {
            filterType: cf,
            sceneType: csf === "ALL" ? undefined : csf,
            page: 1,
            size: 30
          }),
          reGet<any>("workphone/wechat/paged", { filterType: wf, page: 1, size: 40 }),
          reGet<any[]>("workphone/devices"),
          reGet<any>("workphone/config")
        ]);
        setCallData(cRes);
        setWxData(wRes);
        setDevices(dRes || []);
        setConfig(cfgRes);
      } catch (e: any) {
        void Taro.showToast({ title: e?.message || "加载工作机留痕失败", icon: "none" });
      } finally {
        setLoading(false);
      }
    },
    [callFilter, callSceneFilter, wxFilter]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const pickWechatScreenshotHub = () => {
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
          const form: Record<string, string> = {};
          if (quickForm.customerName.trim()) form.customerName = quickForm.customerName.trim();
          const rows = await reUploadFile<any[]>("workphone/wechat/upload-screenshot", filePath, form);
          void Taro.showToast({ title: `已识图归档 ${Array.isArray(rows) ? rows.length : 1} 条微信`, icon: "success" });
          setActiveTab("wechat");
          await loadAll();
        } catch (e: any) {
          void Taro.showToast({ title: e?.message || "微信截图识图失败", icon: "none" });
        } finally {
          Taro.hideLoading();
          setOcrUploading(false);
        }
      }
    });
  };

  const submitQuickCallHub = async () => {
    setQuickSaving(true);
    try {
      await rePost("workphone/calls", {
        sceneType: quickForm.sceneType,
        projectName: quickForm.projectName.trim() || undefined,
        customerName: quickForm.customerName.trim() || "现场客户",
        durationSec: Math.max(1, Number(quickForm.durationSec) || 90),
        direction: "OUTBOUND",
        connectStatus: "CONNECTED",
        transcriptText: quickForm.transcriptText.trim() || undefined,
        sourceChannel: "APP_LOCAL_UPLOAD"
      });
      void Taro.showToast({ title: "录音记录已上报归档", icon: "success" });
      setQuickForm((p) => ({ ...p, transcriptText: "" }));
      setShowQuickUpload(false);
      setActiveTab("calls");
      await loadAll();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "上报失败", icon: "none" });
    } finally {
      setQuickSaving(false);
    }
  };

  const triggerSync = async (scenario: "STANDARD" | "RISK_DEMO") => {
    setSyncing(true);
    try {
      const res: any = await rePost("workphone/ec/sync", { scenario });
      void Taro.showToast({ title: res?.message || "同步完成", icon: "none" });
      if (scenario === "RISK_DEMO") {
        setWxFilter("RISK");
        setActiveTab("wechat");
        await loadAll({ wxFilter: "RISK" });
      } else {
        await loadAll();
      }
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "同步失败", icon: "none" });
    } finally {
      setSyncing(false);
    }
  };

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
      void Taro.showToast({ title: "录音加载失败", icon: "none" });
    });
    ctx.play();
  };

  const copyUrl = (url?: string) => {
    if (!url) return;
    void Taro.setClipboardData({
      data: url,
      success: () => {
        void Taro.showToast({ title: "回调地址已复制", icon: "success" });
      }
    });
  };

  const openCustomer = (oppId?: number) => {
    if (!oppId) return;
    void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", oppId) });
  };

  return (
    <View className="m-wp-center">
      <View className="m-wp-hero">
        <View className="m-wp-kpis">
          <View className="kpi">
            <Text className="num">
              {callData?.totalCalls ?? 0}/{callData?.validCalls ?? 0}
            </Text>
            <Text className="lbl">总呼/有效通次</Text>
          </View>
          <View className="kpi">
            <Text className="num">{wxData?.totalMessages ?? 0}</Text>
            <Text className="lbl">微信存档条数</Text>
          </View>
          <View className="kpi">
            <Text className="num danger">
              {(callData?.riskCallCount || 0) + (wxData?.riskMessageCount || 0)}
            </Text>
            <Text className="lbl">防飞单预警</Text>
          </View>
          <View className="kpi">
            <Text className="num ok">{devices.length}台</Text>
            <Text className="lbl">EC/定制机在线</Text>
          </View>
        </View>
        <View className="m-wp-top-btns">
          <Button size="mini" className="btn-pri" disabled={ocrUploading} onClick={pickWechatScreenshotHub}>
            {ocrUploading ? "识图中…" : "微信截图AI识图"}
          </Button>
          <Button size="mini" className="btn-soft" onClick={() => setShowQuickUpload((v) => !v)}>
            {showQuickUpload ? "收起上报" : "+上报录音"}
          </Button>
          <Button size="mini" className="btn-soft" disabled={syncing} onClick={() => void triggerSync("STANDARD")}>
            {syncing ? "同步中…" : "同步EC"}
          </Button>
        </View>
      </View>

      {showQuickUpload && (
        <View className="m-card">
          <Text className="strong">快捷上报录音（电话 / 现场带看 / 坐下谈单）</Text>
          <View className="m-filter-pills">
            {[
              ["CALL", "电话"],
              ["VISIT_ONSITE", "现场带看"],
              ["NEGOTIATION", "坐下谈单"]
            ].map(([k, lbl]) => (
              <Button
                key={k}
                size="mini"
                className={quickForm.sceneType === k ? "on" : ""}
                onClick={() => setQuickForm((p) => ({ ...p, sceneType: k }))}
              >
                {lbl}
              </Button>
            ))}
          </View>
          <Input
            value={quickForm.customerName}
            onInput={(e) => setQuickForm((p) => ({ ...p, customerName: e.detail.value }))}
            className="m-inp"
            placeholder="客户称呼（如：周先生）"
          />
          {quickForm.sceneType !== "CALL" && (
            <Input
              value={quickForm.projectName}
              onInput={(e) => setQuickForm((p) => ({ ...p, projectName: e.detail.value }))}
              className="m-inp"
              placeholder="楼盘名称（选填）"
            />
          )}
          <Input
            value={quickForm.durationSec}
            onInput={(e) => setQuickForm((p) => ({ ...p, durationSec: e.detail.value }))}
            type="number"
            className="m-inp"
            placeholder="录音时长（秒）"
          />
          <Textarea
            value={quickForm.transcriptText}
            onInput={(e) => setQuickForm((p) => ({ ...p, transcriptText: e.detail.value }))}
            className="m-area"
            placeholder="选填：粘贴语音转写或核心纪要"
          />
          <Button size="mini" className="btn-pri" disabled={quickSaving} onClick={() => void submitQuickCallHub()}>
            {quickSaving ? "归档中…" : "提交归档并触发 AI 剖析"}
          </Button>
        </View>
      )}

      <View className="m-wp-tabs" style={{ gridTemplateColumns: isCompanyAdmin ? "repeat(4, 1fr)" : "repeat(3, 1fr)" }}>
        <Button className={`tab${activeTab === "calls" ? " active" : ""}`} onClick={() => setActiveTab("calls")}>
          通话录音
        </Button>
        <Button className={`tab${activeTab === "wechat" ? " active" : ""}`} onClick={() => setActiveTab("wechat")}>
          微信留痕
        </Button>
        <Button className={`tab${activeTab === "devices" ? " active" : ""}`} onClick={() => setActiveTab("devices")}>
          定制手机
        </Button>
        {isCompanyAdmin && (
          <Button className={`tab${activeTab === "config" ? " active" : ""}`} onClick={() => setActiveTab("config")}>
            EC双推地址
          </Button>
        )}
      </View>

      {loading ? (
        <View className="m-empty">正在读取数据…</View>
      ) : activeTab === "calls" ? (
        <View className="m-wp-section">
          <View className="m-filter-pills">
            {[
              ["ALL", "全部场景"],
              ["CALL", "📞 电话"],
              ["VISIT_ONSITE", "🏠 现场带看"],
              ["NEGOTIATION", "🤝 案场谈单"]
            ].map(([k, lbl]) => (
              <Button
                key={k}
                size="mini"
                className={callSceneFilter === k ? "on" : ""}
                onClick={() => {
                  setCallSceneFilter(k);
                  void loadAll({ callSceneFilter: k });
                }}
              >
                {lbl}
              </Button>
            ))}
          </View>
          <View className="m-filter-pills">
            {[
              ["ALL", "全部状态"],
              ["VALID", "有效跟进"],
              ["SHORT", "未达标短呼"],
              ["RISK", "疑似飞单"]
            ].map(([k, lbl]) => (
              <Button
                key={k}
                size="mini"
                className={callFilter === k ? "on" : ""}
                onClick={() => {
                  setCallFilter(k);
                  void loadAll({ callFilter: k });
                }}
              >
                {lbl}
              </Button>
            ))}
          </View>
          {!callData?.items?.length && <View className="m-empty">当前筛选下暂无录音记录</View>}
          {(callData?.items || []).map((c: any) => (
            <View key={c.id} className={`m-card${c.riskFlag ? " risk-border" : ""}`}>
              <View className="c-head">
                <Text className={`badge${c.sceneType === "NEGOTIATION" ? " warn" : c.sceneType === "VISIT_ONSITE" ? " ok" : ""}`}>
                  {c.sceneType === "NEGOTIATION"
                    ? "🤝 案场谈单"
                    : c.sceneType === "VISIT_ONSITE"
                      ? "🏠 现场带看"
                      : "📞 电话外呼"}
                </Text>
                {c.projectName && <Text className="badge">{c.projectName}</Text>}
                <Text className={`badge${c.validCall ? " ok" : ""}`}>{fmtDuration(c.durationSec)}</Text>
                <Text className="time">{fmtTime(c.startedAt)}</Text>
              </View>
              <View onClick={() => openCustomer(c.opportunityId)}>
                <Text className="strong">
                  {c.advisorName} ↔ {c.customerName}
                </Text>
                <Text className="sub"> ({c.customerPhoneMasked}) ›</Text>
              </View>
              <View style={{ margin: "4px 0", display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <Button size="mini" className="btn-pri" onClick={() => togglePlay(c)}>
                  {playingCallId === c.id ? "⏹ 停止播放录音" : `▶ 播放通话录音 (${fmtDuration(c.durationSec)})`}
                </Button>
                <Button
                  size="mini"
                  className="btn-soft"
                  onClick={() => {
                    setDeepCallId(c.id);
                    setDeepVisible(true);
                  }}
                >
                  🎯 AI双向解剖
                </Button>
              </View>
              {c.aiSummary && <Text className="ai-box">🤖 {c.aiSummary}</Text>}
              {c.riskFlag && <Text className="risk-box">🚨 {c.riskReason}</Text>}
            </View>
          ))}
        </View>
      ) : activeTab === "wechat" ? (
        <View className="m-wp-section">
          <View className="m-filter-pills">
            {[
              ["ALL", "全部消息"],
              ["RISK", `飞单预警 (${wxData?.riskMessageCount || 0})`],
              ["RECALLED", `撤回留底 (${wxData?.recalledCount || 0})`]
            ].map(([k, lbl]) => (
              <Button
                key={k}
                size="mini"
                className={wxFilter === k ? "on" : ""}
                onClick={() => {
                  setWxFilter(k);
                  void loadAll({ wxFilter: k });
                }}
              >
                {lbl}
              </Button>
            ))}
          </View>
          {!wxData?.items?.length && <View className="m-empty">当前筛选下暂无微信存档消息</View>}
          {(wxData?.items || []).map((w: any) => (
            <View key={w.id} className={`m-card${w.riskFlag ? " risk-border" : ""}`}>
              <View className="c-head">
                <Text className="badge">{w.senderRole === "ADVISOR" ? "顾问发出" : "客户发来"}</Text>
                <Text className="badge">{SOURCE_LABELS[w.sourceChannel] || w.sourceChannel}</Text>
                {w.recalled && <Text className="badge warn">已撤回·留底</Text>}
                <Text className="time">{fmtTime(w.sentAt)}</Text>
              </View>
              <View onClick={() => openCustomer(w.opportunityId)}>
                <Text className="strong">
                  {w.advisorName} ↔ {w.customerWechatNick || w.customerName} ›
                </Text>
              </View>
              <Text className={`wx-content${w.recalled ? " strike" : ""}`}>{w.contentText}</Text>
              {w.riskFlag && <Text className="risk-box">⚠️ {w.riskReason}</Text>}
            </View>
          ))}
        </View>
      ) : activeTab === "devices" ? (
        <View className="m-wp-section">
          {!devices.length && <View className="m-empty">暂未绑定定制工作手机</View>}
          {devices.map((d) => (
            <View key={d.id} className="m-card">
              <View className="c-head">
                <Text className="strong">{d.deviceModel}</Text>
                <Text className="badge ok">{d.deviceStatus === "ONLINE" ? "双推在线" : d.deviceStatus}</Text>
              </View>
              <Text className="meta-line">
                设备号：{d.deviceCode} · 本机号：{d.workPhone || "-"}
              </Text>
              <Text className="meta-line">
                工作微信：{d.wechatNickname || "-"} ({d.wechatId || "-"})
              </Text>
              <Text className="meta-line">
                EC坐席ID：{d.ecUserId || "-"} · 领用人：{d.boundUserName || "待分配"}
              </Text>
              <Text className="meta-line">
                累计采集：通话 {d.callCount} 通 · 微信 {d.wechatCount} 条
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <View className="m-wp-section">
          <View className="m-card">
            <Text className="strong">
              双推并行模式：{config?.dualForwardEnabled ? "✅ 已开启（EC原软件与天枢同时收数据）" : "单向接收"}
            </Text>
            <Text className="meta-line">EC 企业ID (corpId)：{config?.ecCorpId || "未填写"}</Text>
            <Text className="meta-line">EC 应用ID (appId)：{config?.ecAppId || "未填写"}</Text>
            <Text className="meta-line">
              有效跟进通时门槛：≥ {config?.validCallMinSeconds || 30} 秒自动顺延公海保护期
            </Text>
          </View>
          <View className="m-card">
            <Text className="strong">① EC 开放平台统一 Webhook 地址</Text>
            <Text className="code-line">{config?.ecWebhookUrl}</Text>
            <Button size="mini" className="btn-pri" onClick={() => copyUrl(config?.ecWebhookUrl)}>
              一键复制 EC 回调地址
            </Button>
          </View>
          <View className="m-card">
            <Text className="strong">② 定制工作机通话录音回调地址</Text>
            <Text className="code-line">{config?.callWebhookUrl}</Text>
            <Button size="mini" className="btn-soft" onClick={() => copyUrl(config?.callWebhookUrl)}>
              复制录音回调地址
            </Button>
          </View>
          <View className="m-card">
            <Text className="strong">③ 定制工作机微信消息回调地址</Text>
            <Text className="code-line">{config?.wechatWebhookUrl}</Text>
            <Button size="mini" className="btn-soft" onClick={() => copyUrl(config?.wechatWebhookUrl)}>
              复制微信回调地址
            </Button>
          </View>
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

export default ReMobileWorkphoneCenter;
