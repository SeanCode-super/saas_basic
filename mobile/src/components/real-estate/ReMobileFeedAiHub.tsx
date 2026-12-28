import { useCallback, useEffect, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, Text, View } from "@tarojs/components";
import { hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import { reGet, rePost } from "@/utils/re-queues";
import "./mobile-extra-b.scss";

function fmtMoney(n?: number): string {
  return "¥" + Number(n || 0).toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

export function ReMobileFeedAiHub() {
  const [tab, setTab] = useState<"rescue" | "visit" | "grading" | "wakeup" | "roi">("rescue");
  const [loading, setLoading] = useState(false);
  const canManage =
    hasReAction("governance") || hasReAction("manage") || hasReAction("assign") || hasReAction("lead_dispatch");

  const [roi, setRoi] = useState<any>(null);
  const [rescue, setRescue] = useState<any>(null);
  const [visitRadar, setVisitRadar] = useState<any>(null);
  const [grading, setGrading] = useState<any>(null);
  const [wakeup, setWakeup] = useState<any>(null);

  const [wakeupForm, setWakeupForm] = useState({
    triggerType: "DISCOUNT_SPECIAL",
    projectName: "",
    hookDetail: ""
  });

  const copyScript = (text: string, label = "AI话术") => {
    void Taro.setClipboardData({
      data: text,
      success: () => {
        void Taro.showToast({ title: `${label}已复制`, icon: "success" });
      }
    });
  };

  const openOpp = (id?: number) => {
    if (!id) return;
    void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) });
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [r1, r2, r3, r4, r5] = await Promise.all([
        reGet<any>("ai/feed/roi"),
        reGet<any>("ai/feed/golden-rescue"),
        reGet<any>("ai/feed/intent-grading"),
        reGet<any>("ai/feed/dormant-wakeup", { ...wakeupForm }),
        reGet<any>("ai/feed/visit-conversion")
      ]);
      setRoi(r1);
      setRescue(r2);
      setGrading(r3);
      setWakeup(r4);
      setVisitRadar(r5);
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "加载AI提转化引擎失败", icon: "none" });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleReassign = async (oppId: number, targetUserId?: number) => {
    if (!targetUserId) return;
    try {
      const res: any = await rePost(`ai/feed/golden-rescue/${oppId}/reassign`, { targetUserId });
      void Taro.showToast({ title: `待${res?.newOwnerName}签收，原顾问继续负责`, icon: "none" });
      setRescue(await reGet<any>("ai/feed/golden-rescue"));
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "改派失败", icon: "none" });
    }
  };

  const scanWakeup = async () => {
    try {
      const w = await reGet<any>("ai/feed/dormant-wakeup", { ...wakeupForm });
      setWakeup(w);
      void Taro.showToast({ title: `匹配到 ${w?.matchedCount || 0} 位老客`, icon: "none" });
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "扫描失败", icon: "none" });
    }
  };

  const dispatchOneWakeup = async (oppId: number) => {
    try {
      await rePost("ai/feed/dormant-wakeup/dispatch", {
        opportunityIds: [oppId],
        triggerLabel: wakeup?.triggerLabel,
        projectName: wakeupForm.projectName,
        hookDetail: wakeupForm.hookDetail
      });
      void Taro.showToast({ title: "已下发唤醒提醒任务", icon: "success" });
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "下发失败", icon: "none" });
    }
  };

  return (
    <View className="mf-ai-wrap">
      <View className="mf-tabs" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
        <Button className={`mf-tab${tab === "rescue" ? " on" : ""}`} onClick={() => setTab("rescue")}>
          首呼({rescue?.totalAtRisk || 0})
        </Button>
        <Button className={`mf-tab${tab === "visit" ? " on" : ""}`} onClick={() => setTab("visit")}>
          约看({visitRadar?.readyToPushCount || 0})
        </Button>
        <Button className={`mf-tab${tab === "grading" ? " on" : ""}`} onClick={() => setTab("grading")}>
          A+({grading?.aPlusCount || 0})
        </Button>
        <Button className={`mf-tab${tab === "wakeup" ? " on" : ""}`} onClick={() => setTab("wakeup")}>
          唤醒
        </Button>
        <Button className={`mf-tab${tab === "roi" ? " on" : ""}`} onClick={() => setTab("roi")}>
          ROI
        </Button>
      </View>

      {loading && !roi ? (
        <View className="mf-empty">AI 正在扫描信息流转化数据…</View>
      ) : tab === "rescue" ? (
        <View className="mf-sec">
          <View className="mf-banner warn">{rescue?.aiSummary}</View>
          {!rescue?.rescueLeads?.length && <View className="mf-empty">所有新线索均已完成有效首呼 🎉</View>}
          {(rescue?.rescueLeads || []).map((item: any) => (
            <View key={item.opportunityId} className="mf-card">
              <View className="c-top">
                <Text className="strong" onClick={() => openOpp(item.opportunityId)}>
                  {item.customerName} ›
                </Text>
                <Text className="tag danger">
                  超时 {item.elapsedMinutes} 分 · {item.rescueStatus}
                </Text>
              </View>
              <Text className="sub">
                归属：{item.ownerUserName} · 建议接手人　{item.recommendedAdvisorName} ({item.recommendedReason})
              </Text>
              <View className="script-box">{item.aiIcebreakerWechat}</View>
              <View className="btn-row">
                <Button size="mini" className="btn-pri" onClick={() => copyScript(item.aiIcebreakerWechat, "破冰微信钩子")}>
                  复制破冰微信
                </Button>
                {canManage && item.recommendedAdvisorId && item.recommendedAdvisorId !== item.ownerUserId && (
                  <Button
                    size="mini"
                    className="btn-danger"
                    onClick={() => void handleReassign(item.opportunityId, item.recommendedAdvisorId)}
                  >
                    发起转交
                  </Button>
                )}
              </View>
            </View>
          ))}
        </View>
      ) : tab === "visit" ? (
        <View className="mf-sec">
          <View className="mf-banner info">{visitRadar?.aiSummary}</View>
          {!visitRadar?.leads?.length && <View className="mf-empty">当前活跃客户均已完成实地带看 🎉</View>}
          {(visitRadar?.leads || []).map((v: any) => (
            <View key={v.opportunityId} className="mf-card">
              <View className="c-top">
                <Text className="strong" onClick={() => openOpp(v.opportunityId)}>
                  {v.customerName} ›
                </Text>
                <Text className={`tag ${v.visitPriorityScore >= 80 ? "danger" : "warn"}`}>
                  约看分 {v.visitPriorityScore} · {v.blockerLabel}
                </Text>
              </View>
              <Text className="sub">卡点诊断：{v.blockerEvidence}</Text>
              <Text className="sub" style={{ color: "#15803d", fontWeight: 600 }}>
                🎯 邀约钩子：{v.recommendedVisitHook}
              </Text>
              <View className="script-box">{v.tailoredInviteWechatScript}</View>
              <View className="btn-row">
                <Button size="mini" className="btn-pri" onClick={() => copyScript(v.tailoredInviteWechatScript, "定制约看话术")}>
                  一键复制约看微信
                </Button>
                <Button size="mini" className="btn-soft" onClick={() => openOpp(v.opportunityId)}>
                  进入客户档案
                </Button>
              </View>
            </View>
          ))}
        </View>
      ) : tab === "grading" ? (
        <View className="mf-sec">
          <View className="mf-banner info">{grading?.aiSummary}</View>
          {(grading?.items || []).map((g: any) => (
            <View key={g.opportunityId} className="mf-card">
              <View className="c-top">
                <Text className="strong" onClick={() => openOpp(g.opportunityId)}>
                  {g.customerName} ›
                </Text>
                <Text className={`tag ${g.grade === "A+" ? "danger" : g.grade === "A" ? "warn" : ""}`}>
                  {g.gradeLabel} · {g.aiScore}分
                </Text>
              </View>
              <View className="sig-row">
                {(g.buyingSignals || []).map((s: string) => (
                  <Text key={s} className="sig">
                    {s}
                  </Text>
                ))}
              </View>
              <Text className="sub">{g.evidenceSnippet}</Text>
              <Text className="sub" style={{ color: "#1d4ed8" }}>
                💡 下一步：{g.recommendedAction}
              </Text>
              <View className="btn-row">
                <Button size="mini" className="btn-pri" onClick={() => copyScript(g.closingScript, "AI逼定话术")}>
                  复制逼定话术
                </Button>
                <Button size="mini" className="btn-soft" onClick={() => openOpp(g.opportunityId)}>
                  看客户与录音
                </Button>
              </View>
            </View>
          ))}
        </View>
      ) : tab === "wakeup" ? (
        <View className="mf-sec">
          <View className="mf-card" style={{ background: "#f8fafc" }}>
            <Input
              value={wakeupForm.projectName}
              onInput={(e) => setWakeupForm((p) => ({ ...p, projectName: e.detail.value }))}
              className="mf-inp"
              placeholder="待核实项目（选填）"
            />
            <Input
              value={wakeupForm.hookDetail}
              onInput={(e) => setWakeupForm((p) => ({ ...p, hookDetail: e.detail.value }))}
              className="mf-inp"
              placeholder="内部备注（不发给客户）"
            />
            <Button size="mini" className="btn-pri" onClick={() => void scanWakeup()}>
              刷新回访清单
            </Button>
            {wakeup && (
              <Text className="sub" style={{ color: "#15803d", fontWeight: 600 }}>
                {wakeup.estimatedValueHint}
              </Text>
            )}
          </View>
          {(wakeup?.leads || []).map((w: any) => (
            <View key={w.opportunityId} className="mf-card">
              <View className="c-top">
                <Text className="strong" onClick={() => openOpp(w.opportunityId)}>
                  {w.customerName} ›
                </Text>
                <Text className="tag warn">
                  未互动 {w.dormantDays}天
                </Text>
              </View>
              <Text className="sub">{w.memoryAnchor}</Text>
              <View className="script-box">{w.aiWakeupWechatScript}</View>
              <View className="btn-row">
                <Button size="mini" className="btn-pri" onClick={() => copyScript(w.aiWakeupWechatScript, "老客唤醒话术")}>
                  复制唤醒微信
                </Button>
                <Button size="mini" className="btn-soft" disabled={!w.canDispatch} onClick={() => void dispatchOneWakeup(w.opportunityId)}>
                  派发跟进提醒
                </Button>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View className="mf-sec">
          <View className="mf-banner info">{roi?.aiExecutiveSummary}</View>
          {roi && (
            <View className="mf-kpi-grid">
              <View className="k">
                <Text className="v">{roi.showCosts ? fmtMoney(roi.totalMonthlySpend) : "—"}</Text>
                <Text className="l">月度总花费</Text>
              </View>
              <View className="k">
                <Text className="v">{roi.totalLeads}条</Text>
                <Text className="l">总线索({roi.showCosts && roi.totalLeads ? fmtMoney(roi.avgCostPerLead) : "—"}/条)</Text>
              </View>
              <View className="k">
                <Text className="v danger">{roi.totalDeals}单</Text>
                <Text className="l">成单({roi.overallConversionPct}%)</Text>
              </View>
              <View className="k">
                <Text className="v ok">{roi.channels.length}个</Text>
                <Text className="l">可见计划</Text>
              </View>
            </View>
          )}
          {(roi?.channels || []).map((ch: any) => (
            <View key={ch.channelCode} className="mf-card">
              <View className="c-top">
                <Text className="strong">{ch.channelName}</Text>
                <Text className={`tag ${ch.aiDecisionType || ""}`}>{ch.aiDecision}</Text>
              </View>
              <Text className="sub">
                花费 {roi?.showCosts ? fmtMoney(ch.monthlySpend) : "—"} · {ch.totalLeads}条 · 有效通时率 {ch.validCallRatePct}% · 高意向率{" "}
                {ch.highIntentRatePct}%
              </Text>
              <Text className="sub">
                成单 {ch.dealCount} 单 · 单均成本 {roi?.showCosts && ch.dealCount ? fmtMoney(ch.costPerDeal) : "—"}
              </Text>
              <Text className="sub" style={{ color: "#334155" }}>
                {ch.aiReason}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default ReMobileFeedAiHub;
