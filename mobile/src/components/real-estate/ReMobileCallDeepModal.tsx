import { useCallback, useEffect, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, ScrollView, Text, View } from "@tarojs/components";
import { reGet } from "@/utils/re-queues";
import { ReMobileAdvisorAiModal } from "./ReMobileAdvisorAiModal";
import "./mobile-extra-b.scss";

export interface ReMobileCallDeepModalProps {
  visible: boolean;
  callId?: number;
  onClose?: () => void;
  onUpdateVisible?: (val: boolean) => void;
}

export function ReMobileCallDeepModal({
  visible,
  callId,
  onClose,
  onUpdateVisible
}: ReMobileCallDeepModalProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [roleplayVisible, setRoleplayVisible] = useState(false);

  const load = useCallback(
    async (refresh = false) => {
      if (!callId) return;
      setLoading(true);
      try {
        setData(
          await reGet<any>(
            `ai/feed/calls/${callId}/deep-analysis`,
            refresh ? { refresh: true } : undefined
          )
        );
      } catch (e: any) {
        void Taro.showToast({ title: e?.message || "深度解剖加载失败", icon: "none" });
      } finally {
        setLoading(false);
      }
    },
    [callId]
  );

  useEffect(() => {
    if (visible && callId) void load(false);
  }, [visible, callId, load]);

  const copyText = (txt: string) => {
    void Taro.setClipboardData({
      data: txt,
      success: () => {
        void Taro.showToast({ title: "销冠示范改写已复制", icon: "success" });
      }
    });
  };

  const close = () => {
    onUpdateVisible?.(false);
    onClose?.();
  };

  if (!visible) return null;

  return (
    <View className="mdeep-mask" onClick={close}>
      <View className="mdeep-sheet" onClick={(e) => e.stopPropagation()}>
        <View className="mdeep-head">
          <Text className="mdeep-title">🎯 {data?.sceneLabel || "AI 双向录音深度解剖"}</Text>
          <View style={{ display: "flex", gap: "6px" }}>
            <Button size="mini" className="mdeep-close" onClick={() => void load(true)}>
              🔄重析
            </Button>
            <Button size="mini" className="mdeep-close" onClick={close}>
              关闭
            </Button>
          </View>
        </View>

        <ScrollView scrollY className="mdeep-body">
          {loading ? (
            <View className="mdeep-empty">AI 正在双向剖析顾问与客户对话…</View>
          ) : data ? (
            <>
              <View
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  marginBottom: "8px"
                }}
              >
                {data.aiSource && (
                  <Text className={`pill${String(data.aiSource).startsWith("LLM:") ? " ok" : ""}`}>
                    {String(data.aiSource).startsWith("LLM:")
                      ? `真实大模型: ${String(data.aiSource).slice(4)}`
                      : "规则兜底引擎"}
                  </Text>
                )}
                <Button size="mini" className="btn-copy" style={{ margin: 0 }} onClick={() => setRoleplayVisible(true)}>
                  拿这个客户实战对练
                </Button>
              </View>

              <View className="mdeep-scores">
                <View className="sc">
                  <Text className="lbl">顾问SOP得分</Text>
                  <Text className="val">{data.overallAdvisorScore}分</Text>
                </View>
                <View className="sc">
                  <Text className="lbl">客户实时意向</Text>
                  <Text className="val ok">{data.customerIntentScore}分</Text>
                </View>
                <View className="sc">
                  <Text className="lbl">顾问/客户开口</Text>
                  <Text className="val">
                    {data.advisorTalkPct}%/{data.customerTalkPct}%
                  </Text>
                </View>
              </View>

              <View className="mdeep-sec">
                <Text className="sec-t">① 销售顾问 5 维 SOP 体检 · {data.talkBalanceLabel}</Text>
                {(data.advisorSopChecks || []).map((s: any) => (
                  <View key={s.key} className={`sop-row${!s.passed ? " bad" : ""}`}>
                    <Text className="s-name">
                      {s.passed ? "✅" : "❌"} {s.title} ({s.score}/{s.maxScore})
                    </Text>
                    <Text className="s-desc">{s.comment}</Text>
                  </View>
                ))}
              </View>

              <View className="mdeep-sec">
                <Text className="sec-t">② 失分原话 ↔ 🏆 销冠示范逐句改写</Text>
                {(data.championRewrites || []).map((rw: any, i: number) => (
                  <View key={i} className="rw-box">
                    <Text className="rw-tag">{rw.issueTag}</Text>
                    <Text className="rw-bad">原话：{rw.weakQuote}</Text>
                    <Text className="rw-good">🏆 销冠示范：{rw.championRewrite}</Text>
                    <Button size="mini" className="btn-copy" onClick={() => copyText(rw.championRewrite)}>
                      一键复制销冠话术
                    </Button>
                  </View>
                ))}
              </View>

              {((data.decisionMakerStances && data.decisionMakerStances.length > 0) ||
                (data.onsiteUnitFeedback && data.onsiteUnitFeedback.length > 0)) && (
                <View className="mdeep-sec">
                  <Text className="sec-t">
                    👥 多决策人站队拆解 &amp; 房号真实好恶{data.projectName ? ` (${data.projectName})` : ""}
                  </Text>
                  {(data.decisionMakerStances || []).map((st: any, idx: number) => (
                    <View
                      key={idx}
                      className={`sop-row${st.stance && String(st.stance).includes("卡点") ? " bad" : ""}`}
                    >
                      <Text className="s-name">
                        {st.roleName} · {st.stance}
                      </Text>
                      <Text className="s-desc">
                        关注：{st.keyFocus} ｜ {st.concern}
                      </Text>
                    </View>
                  ))}
                  {data.onsiteUnitFeedback?.length > 0 && (
                    <View className="tag-list">
                      {data.onsiteUnitFeedback.map((fb: string, i: number) => (
                        <Text key={i} className="pill ok">
                          {fb}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              )}

              <View className="mdeep-sec">
                <Text className="sec-t">③ 客户心理画像与隐性抗性</Text>
                <Text className="s-desc" style={{ color: "#1d4ed8", fontWeight: 600 }}>
                  情绪：{data.customerSentimentTrajectory}
                </Text>
                <View className="tag-list">
                  {(data.customerHiddenObjections || []).map((o: string) => (
                    <Text key={o} className="pill bad">
                      {o}
                    </Text>
                  ))}
                  {(data.extractedProfileTags || []).map((t: string) => (
                    <Text key={t} className="pill ok">
                      {t}
                    </Text>
                  ))}
                </View>
                <Text className="next-box">🚀 {data.nextWinningMove}</Text>
              </View>

              <View className="mdeep-sec">
                <Text className="sec-t">④ 纵向多通演变 · {data.longitudinalTrendLabel}</Text>
                {(data.longitudinalPoints || []).map((pt: any) => (
                  <View key={pt.callId} className="long-row">
                    <Text>
                      第{pt.sequenceNo}通 · {pt.customerIntentScore}分 ({pt.sentimentLabel}) · {pt.durationSec}秒 ·{" "}
                      {pt.keyShift}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </ScrollView>
      </View>

      <ReMobileAdvisorAiModal
        visible={roleplayVisible}
        onUpdateVisible={setRoleplayVisible}
        initialTab="roleplay"
        callId={data?.callId || callId}
        opportunityId={data?.opportunityId}
        customerName={data?.customerName}
      />
    </View>
  );
}

export default ReMobileCallDeepModal;
