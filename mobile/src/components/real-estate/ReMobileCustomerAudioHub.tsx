import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Text, View } from "@tarojs/components";
import { reGet } from "@/utils/re-queues";
import { ReMobileCallDeepModal } from "./ReMobileCallDeepModal";
import { ReMobileAdvisorAiModal, type MobileAdvisorAiTab } from "./ReMobileAdvisorAiModal";
import "./mobile-extra-b.scss";

export interface ReMobileCustomerAudioHubProps {
  opportunityId: number;
}

function fmtDuration(sec: number): string {
  const n = Number(sec || 0);
  if (n <= 0) return "0秒";
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function resolveAudioUrl(url?: string): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (process.env.TARO_ENV === "h5") return url;
  const origin = String(process.env.TARO_APP_API_ORIGIN || "http://127.0.0.1:18082").replace(/\/+$/, "");
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function ReMobileCustomerAudioHub({ opportunityId }: ReMobileCustomerAudioHubProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [innerTab, setInnerTab] = useState<"summary" | "review" | "audios">("summary");
  const [stageFilter, setStageFilter] = useState<"ALL" | "CALL" | "VISIT_ONSITE" | "NEGOTIATION">("ALL");

  const [deepVisible, setDeepVisible] = useState(false);
  const [deepCallId, setDeepCallId] = useState<number | undefined>(undefined);

  const [aiModalVisible, setAiModalVisible] = useState(false);
  const [aiModalTab, setAiModalTab] = useState<MobileAdvisorAiTab>("battle");
  const [aiModalCallId, setAiModalCallId] = useState<number | undefined>(undefined);

  const [playingId, setPlayingId] = useState<number | null>(null);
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
    setPlayingId(null);
  }, []);

  useEffect(() => () => stopAudio(), [stopAudio]);

  const load = useCallback(
    async (refresh = false) => {
      if (!opportunityId) return;
      setLoading(true);
      try {
        setData(
          await reGet<any>(
            `ai/feed/opportunities/${opportunityId}/audio-synthesis`,
            refresh ? { refresh: true } : undefined
          )
        );
      } catch (e: any) {
        void Taro.showToast({ title: e?.message || "加载客户合并研判失败", icon: "none" });
      } finally {
        setLoading(false);
      }
    },
    [opportunityId]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const filteredAudios = useMemo(() => {
    const list = data?.individualAudios || [];
    if (stageFilter === "ALL") return list;
    return list.filter((a: any) => (a.sceneType || "CALL") === stageFilter);
  }, [data, stageFilter]);

  const togglePlay = (item: any) => {
    if (playingId === item.callId) {
      stopAudio();
      return;
    }
    stopAudio();
    const src = resolveAudioUrl(item.recordingUrl);
    if (!src) return;
    const ctx = Taro.createInnerAudioContext();
    ctx.src = src;
    audioCtxRef.current = ctx;
    setPlayingId(item.callId);
    ctx.onEnded(() => stopAudio());
    ctx.onError(() => {
      stopAudio();
      void Taro.showToast({ title: "音频加载失败", icon: "none" });
    });
    ctx.play();
  };

  const copyScript = (txt: string) => {
    void Taro.setClipboardData({
      data: txt,
      success: () => {
        void Taro.showToast({ title: "定制微信话术已复制", icon: "success" });
      }
    });
  };

  const openAiTool = (t: MobileAdvisorAiTab, callId?: number) => {
    setAiModalTab(t);
    setAiModalCallId(callId);
    setAiModalVisible(true);
  };

  return (
    <View className="mhub">
      {loading && !data ? (
        <View className="mhub-empty">正在综合全阶段录音研判…</View>
      ) : data ? (
        <>
          <View className="mhub-head">
            <View className="mh-left">
              <Text className="mh-meta">
                电话 {data.callCount} · 带看 {data.visitOnsiteCount} · 谈单 {data.negotiationCount} · 微信{" "}
                {data.wechatMsgCount || 0}
              </Text>
              <Text className="mh-sub">
                {String(data.aiSource || "").startsWith("LLM:") ? String(data.aiSource).slice(4) : "规则引擎"}
              </Text>
            </View>
            <View className="mh-right">
              <Text className="mh-win">胜率 {data.dealWinProbabilityPct}%</Text>
              <Button size="mini" className="mh-btn" disabled={loading} onClick={() => void load(true)}>
                重析
              </Button>
            </View>
          </View>

          <View className="mhub-seg">
            <Button className={`seg${innerTab === "summary" ? " on" : ""}`} onClick={() => setInnerTab("summary")}>
              结论与行动
            </Button>
            <Button className={`seg${innerTab === "review" ? " on" : ""}`} onClick={() => setInnerTab("review")}>
              验真与复盘
            </Button>
            <Button className={`seg${innerTab === "audios" ? " on" : ""}`} onClick={() => setInnerTab("audios")}>
              录音({data.totalAudios})
            </Button>
          </View>

          <View className="pills">
            <Button size="mini" className="fp" onClick={() => openAiTool("battle")}>
              30秒战前卡
            </Button>
            <Button size="mini" className="fp on" onClick={() => openAiTool("reply")}>
              秒回外挂
            </Button>
            <Button size="mini" className="fp" onClick={() => openAiTool("crm")}>
              回写CRM
            </Button>
            <Button size="mini" className="fp" onClick={() => openAiTool("proposal")}>
              算价方案
            </Button>
            <Button
              size="mini"
              className="fp"
              onClick={() => openAiTool("roleplay", data.individualAudios?.[0]?.callId)}
            >
              客户对练
            </Button>
          </View>

          {innerTab === "summary" ? (
            <View className="mhub-sec">
              <View className="card">
                <Text className="c-lbl">全渠道心态演变</Text>
                <Text className="c-txt">{data.evolutionStory}</Text>
              </View>
              {data.wechatInteractionSummary && (
                <View className="card">
                  <Text className="c-lbl">微信互动诊断（{data.wechatMsgCount || 0} 条留痕）</Text>
                  <Text className="c-txt">{data.wechatInteractionSummary}</Text>
                </View>
              )}
              {data.unifiedDecisionMap?.length > 0 && (
                <View className="card">
                  <Text className="c-lbl">家庭决策人站队</Text>
                  {data.unifiedDecisionMap.map((st: any, i: number) => (
                    <View key={i} className="st-row">
                      <View className="st-head">
                        <Text className="st-name">{st.roleName}</Text>
                        <Text
                          className={`st-tag ${
                            String(st.stance || "").includes("支持")
                              ? "ok"
                              : String(st.stance || "").includes("卡点")
                                ? "bad"
                                : "warn"
                          }`}
                        >
                          {st.stance}
                        </Text>
                      </View>
                      <Text className="c-sub">
                        {st.keyFocus} ｜ {st.concern}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              <View className="card">
                <Text className="c-lbl">48~72 小时破局动作</Text>
                {(data.closingBattlePlan || []).map((p: string, i: number) => (
                  <Text key={i} className="c-txt">
                    {p}
                  </Text>
                ))}
              </View>
              <View className="card">
                <View className="st-head">
                  <Text className="c-lbl" style={{ margin: 0 }}>
                    定制微信话术
                  </Text>
                  <Button size="mini" className="copy-btn" onClick={() => copyScript(data.mergedWechatScript)}>
                    复制话术
                  </Button>
                </View>
                <Text className="quote">{data.mergedWechatScript}</Text>
              </View>
            </View>
          ) : innerTab === "review" ? (
            <View className="mhub-sec">
              <View className="card">
                <Text className="c-lbl">跨阶段交叉验真（真实想法）</Text>
                {(data.contradictionsAndTruths || []).map((t: string, i: number) => (
                  <Text key={i} className="c-txt">
                    • {t}
                  </Text>
                ))}
              </View>
              <View className="card">
                <Text className="c-lbl">顾问反复短板</Text>
                {(data.consistentAdvisorGaps || []).map((g: string, i: number) => (
                  <Text key={i} className="c-txt">
                    • {g}
                  </Text>
                ))}
              </View>
            </View>
          ) : (
            <View className="mhub-sec">
              <View className="pills">
                {(
                  [
                    ["ALL", "全部"],
                    ["CALL", "电话"],
                    ["VISIT_ONSITE", "带看"],
                    ["NEGOTIATION", "谈单"]
                  ] as const
                ).map(([k, lbl]) => (
                  <Button
                    key={k}
                    size="mini"
                    className={`fp${stageFilter === k ? " on" : ""}`}
                    onClick={() => setStageFilter(k)}
                  >
                    {lbl}
                  </Button>
                ))}
              </View>
              {filteredAudios.map((item: any) => (
                <View key={item.callId} className="card">
                  <View className="st-head">
                    <Text className="st-name">
                      #{item.sequenceNo} {item.sceneLabel}
                    </Text>
                    <Text className="c-sub">
                      SOP {item.advisorScore} · 意向 {item.customerIntentScore} · {fmtDuration(item.durationSec)}
                    </Text>
                  </View>
                  <Text className="c-sub">抗性：{item.topObjection}</Text>
                  <Text className="c-txt">{item.keyTakeaway}</Text>
                  <View className="pills" style={{ marginTop: "4px" }}>
                    <Button size="mini" className="mh-btn" onClick={() => togglePlay(item)}>
                      {playingId === item.callId ? "停止" : "播放录音"}
                    </Button>
                    <Button
                      size="mini"
                      className="copy-btn"
                      onClick={() => {
                        setDeepCallId(item.callId);
                        setDeepVisible(true);
                      }}
                    >
                      逐句剖析
                    </Button>
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      ) : null}

      <ReMobileCallDeepModal
        visible={deepVisible}
        onUpdateVisible={setDeepVisible}
        callId={deepCallId}
      />
      <ReMobileAdvisorAiModal
        visible={aiModalVisible}
        onUpdateVisible={setAiModalVisible}
        initialTab={aiModalTab}
        opportunityId={opportunityId}
        callId={aiModalCallId}
        customerName={data?.customerName}
      />
    </View>
  );
}

export default ReMobileCustomerAudioHub;
