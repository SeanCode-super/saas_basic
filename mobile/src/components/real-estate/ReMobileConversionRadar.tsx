import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Text, View } from "@tarojs/components";
import { apiGetReConversionRadar, apiNudgeReOpportunityConversion } from "@/services/real-estate";
import { mobileWorkUrl } from "@/utils/re-navigation";
import { ReMobileFeedAiHub } from "./ReMobileFeedAiHub";
import "./mobile-extra-b.scss";

export function ReMobileConversionRadar() {
  const [mode, setMode] = useState<"feed_ai" | "funnel">("feed_ai");
  const [loading, setLoading] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "COMPANY" | "SELF">("ALL");
  const [bucketFilter, setBucketFilter] = useState("ALL");
  const [radar, setRadar] = useState<any>(null);
  const [nudgingId, setNudgingId] = useState<number | null>(null);

  const filteredLeads = useMemo(() => {
    const all = radar?.stalledLeads || [];
    if (bucketFilter === "ALL") return all;
    return all.filter((x: any) => x.bottleneckType === bucketFilter);
  }, [radar, bucketFilter]);

  const radarSeq = useRef(0);
  const load = useCallback(async (src: "ALL" | "COMPANY" | "SELF" = sourceFilter) => {
    setLoading(true);
    const seq = ++radarSeq.current;
    setRadar(null);
    try {
      const data = await apiGetReConversionRadar(src);
      if (seq === radarSeq.current) setRadar(data);
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "转化诊断加载失败", icon: "none" });
    } finally {
      if (seq === radarSeq.current) setLoading(false);
    }
  }, [sourceFilter]);

  useEffect(() => {
    void load(sourceFilter);
  }, [load, sourceFilter]);

  const copyScript = (script: string) => {
    void Taro.setClipboardData({
      data: script,
      success: () => {
        void Taro.showToast({ title: "参考问句已复制", icon: "success" });
      }
    });
  };

  const handleNudge = async (row: any) => {
    if (nudgingId) return;
    setNudgingId(row.opportunityId);
    try {
      await apiNudgeReOpportunityConversion(row.opportunityId, {
        actionTitle: row.suggestedAction
      });
      void Taro.showToast({ title: "已建内部督办，原约定不变", icon: "success" });
      await load();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "派发失败", icon: "none" });
    } finally {
      setNudgingId(null);
    }
  };

  const openOpp = (id: number) => {
    void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) });
  };

  return (
    <View className="mconv-wrap">
      <View className="mconv-pills">
        <Button className={`mpill${mode === "feed_ai" ? " on" : ""}`} onClick={() => setMode("feed_ai")}>
          🔥 信息流AI提转化
        </Button>
        <Button className={`mpill${mode === "funnel" ? " on" : ""}`} onClick={() => setMode("funnel")}>
          客户进展
        </Button>
      </View>

      {mode === "feed_ai" ? (
        <ReMobileFeedAiHub />
      ) : (
        <>
          <View className="mconv-pills">
            {(
              [
                ["ALL", "全部客资"],
                ["COMPANY", "公司资源"],
                ["SELF", "其他来源"]
              ] as const
            ).map(([k, lbl]) => (
              <Button
                key={k}
                className={`mpill${sourceFilter === k ? " on" : ""}`}
                onClick={() => {setSourceFilter(k); setBucketFilter("ALL");}}
              >
                {lbl}
              </Button>
            ))}
          </View>

          {loading && !radar && <View className="mconv-empty">AI 正在扫描全链路转化漏斗…</View>}

          {radar && (
            <>
              <View className="mconv-diag">
                <Text className="mconv-badge">客户进展</Text>
                <Text className="mconv-head">{radar.aiHeadline}</Text>
                <Text className="mconv-sub">{radar.aiSummary}</Text>
              </View>

              <View className="mconv-card">
                <Text className="mconv-card-title">已分配客户进展</Text>
                {(radar.funnel || []).map((st: any) => (
                  <View key={st.stageKey} className="mf-row">
                    <View className="mf-top">
                      <Text className="mf-lbl">{st.stageLabel}</Text>
                      <Text className="mf-val">
                        {st.count}组 {st.stageKey !== "TOTAL" && radar.funnel[0]?.count > 0 ? `· 占比 ${st.rateFromTop}%` : ""}
                      </Text>
                    </View>
                    <View className="mf-track">
                      <View
                        className="mf-fill"
                        style={{ width: `${st.rateFromTop}%` }}
                      />
                    </View>
                  </View>
                ))}
              </View>

              <View className="mconv-card">
                <Text className="mconv-card-title">待核实客户（{filteredLeads.length} 组）</Text>
                <View className="mconv-buckets">
                  {[
                    ["ALL", "全部"],
                    ["GOLDEN_24H_UNTOUCHED", "待首联"],
                    ["FILED_NOT_VISITED", "报备未到访"],
                    ["VISITED_NO_QUOTE", "带看未获批报价"],
                    ["HIGH_INTENT_DORMANT","高意向待复核"]
                  ].map(([k, lbl]) => (
                    <Button
                      key={k}
                      className={`bchip${bucketFilter === k ? " on" : ""}`}
                      onClick={() => setBucketFilter(k)}
                    >
                      {lbl}
                    </Button>
                  ))}
                </View>

                {!filteredLeads.length && (
                  <View className="mconv-empty" style={{ marginTop: "8px" }}>
                    当前分类无卡点滞留客户
                  </View>
                )}

                {filteredLeads.map((row: any) => (
                  <View key={row.opportunityId} className="mlead-box">
                    <View className="mlead-top">
                      <Text className="mlead-name" onClick={() => openOpp(row.opportunityId)}>
                        {row.title}
                      </Text>
                      <Text className="mlead-score">{row.nudgePending ? "已督办" : ""}</Text>
                    </View>
                    <View className="mlead-tags">
                      <Text className="mtag">{row.originBadge}</Text>
                      {row.acquisitionTag && <Text className="mtag warn">{row.acquisitionTag}</Text>}
                      <Text className="mtag danger">{row.bottleneckLabel}</Text>
                      <Text className="mlead-owner">负责：{row.ownerUserName}</Text>
                    </View>
                    <Text className="mlead-diag">{row.diagnosis} · {row.suggestedAction}</Text>
                    {!!row.previousAgreement && <Text className="mlead-diag">原回访安排　{row.previousAgreement}</Text>}
                    <View className="mlead-script">{row.wechatBoostScript}</View>
                    <View className="mlead-acts">
                      <Button className="mact primary" onClick={() => copyScript(row.wechatBoostScript)}>
                        复制微信话术
                      </Button>
                      <Button
                        className="mact warn"
                        disabled={!row.canNudge || row.nudgePending || !!nudgingId}
                        onClick={() => void handleNudge(row)}
                      >
                        {row.nudgePending ? "已督办" : "内部督办"}
                      </Button>
                      <Button className="mact" onClick={() => openOpp(row.opportunityId)}>
                        客户档案
                      </Button>
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}

export default ReMobileConversionRadar;
