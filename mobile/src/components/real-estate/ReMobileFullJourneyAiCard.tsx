import { useCallback, useEffect, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { reGet } from "@/utils/re-queues";
import "./batch-a.scss";

export interface ReMobileFullJourneyAiCardProps {
  opportunityId: number;
}

function statusDot(s: string): string {
  return s === "HEALTHY" ? "🟢" : s === "RISK" ? "🔴" : s === "WARNING" ? "🟡" : "⚪";
}

export function ReMobileFullJourneyAiCard({ opportunityId }: ReMobileFullJourneyAiCardProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);

  const load = useCallback(async () => {
    if (!opportunityId) return;
    setLoading(true);
    try {
      const res = await reGet<any>(`ai/standards/opportunities/${opportunityId}/full-journey-analysis`);
      setData(res);
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "AI全链路研判失败", icon: "none" });
    } finally {
      setLoading(false);
    }
  }, [opportunityId]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyScript = (txt: string) => {
    void Taro.setClipboardData({
      data: txt,
      success: () => void Taro.showToast({ title: "定制微信话术已复制", icon: "success" })
    });
  };

  return (
    <View className="mfj-card">
      <View className="mfj-head">
        <Text className="mfj-title">🧠 客户完整链路 · AI 全景研判</Text>
        <Button size="mini" className="mfj-ref" disabled={loading} onClick={() => void load()}>
          {loading ? "研判中…" : "刷新"}
        </Button>
      </View>

      {loading && !data ? (
        <View className="mfj-empty">AI 正在汇总 6 维链路并按公司底层标准研判…</View>
      ) : data ? (
        <>
          <View className="mfj-hero">
            <Text className="verdict">{data.currentSituationVerdict}</Text>
            <View className="nums">
              <Text className="pill ok">胜率 {data.winProbabilityPct}%</Text>
              <Text className="pill">健康度 {data.journeyHealthScore}分</Text>
              {data.aiSource ? <Text className="pill">{data.aiSource}</Text> : null}
            </View>
            <Text className="bneck">最大卡点：{data.currentBiggestBottleneck}</Text>
          </View>

          <View className="mfj-six">
            {(data.sixStageHealth || []).map((n: any, idx: number) => (
              <View key={n.nodeKey || `stage-${idx}`} className={`node s-${n.status || "PENDING"}`}>
                <Text className="n-t">
                  {statusDot(n.status)} {n.nodeLabel}
                </Text>
                <Text className="n-m">{n.metricSummary}</Text>
              </View>
            ))}
          </View>

          <View className="mfj-sec">
            <Text className="sec-h">🚀 未来 24 小时必做动作</Text>
            {(data.next24hActionPlan || []).map((s: string, idx: number) => (
              <Text key={idx} className="step">
                {s}
              </Text>
            ))}
          </View>

          <View className="mfj-sec">
            <Text className="sec-h">💬 定制微信话术（命中公司话术库：{data.matchedPlaybookScenario}）</Text>
            <Text className="script">{data.tailoredWechatScript}</Text>
            <Button size="mini" className="btn-copy" onClick={() => copyScript(data.tailoredWechatScript || "")}>
              一键复制话术
            </Button>
          </View>
        </>
      ) : null}
    </View>
  );
}

export default ReMobileFullJourneyAiCard;
