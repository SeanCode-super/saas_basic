import FunnelPanel from "./FunnelPanel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Picker, Text, View } from "@tarojs/components";
import { reGet, rePost } from "@/utils/re-queues";
import "./mobile-extra-b.scss";

export interface ReMobileCockpitProps {
  mode: "overview" | "inventory" | "finance" | "rankings";
}

const PERIOD_OPTIONS = [
  { key: "MONTH", label: "月度榜" },
  { key: "QUARTER", label: "季度榜" },
  { key: "YEAR", label: "年度榜" }
] as const;

const METRIC_OPTIONS = [
  { key: "GMV", label: "签约金额" },
  { key: "UNITS", label: "成交套数" },
  { key: "CASH", label: "回款额" },
  { key: "VISITS", label: "带看量" },
  { key: "CONVERSION", label: "转化率" }
] as const;

function fmtMoney(v?: number) {
  if (v == null || !Number.isFinite(Number(v))) return "-";
  return "¥" + Math.round(Number(v)).toLocaleString("zh-CN");
}

export function ReMobileCockpit({ mode }: ReMobileCockpitProps) {
  const [, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [periodMonth, setPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [periodType, setPeriodType] = useState<"MONTH" | "QUARTER" | "YEAR">("MONTH");
  const [rankMetric, setRankMetric] = useState<"GMV" | "UNITS" | "CASH" | "VISITS" | "CONVERSION">("GMV");
  const [rankTab, setRankTab] = useState<"personal" | "team" | "project">("personal");
  const [orgNodes, setOrgNodes] = useState<any[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<number | undefined>(undefined);
  const [overview, setOverview] = useState<any>(null);
  const [inventory, setInventory] = useState<any>(null);
  const [financeRisk, setFinanceRisk] = useState<any>(null);
  const [rankings, setRankings] = useState<any>(null);

  const [mgmtAiTab, setMgmtAiTab] = useState<"briefing" | "loss" | "risk">("briefing");
  const [mgmtAiLoading, setMgmtAiLoading] = useState(false);
  const [mgmtBriefing, setMgmtBriefing] = useState<any>(null);
  const [mgmtLoss, setMgmtLoss] = useState<any>(null);
  const [mgmtRisk, setMgmtRisk] = useState<any>(null);

  const selectedDeptLabel = useMemo(() => {
    if (!selectedDeptId) return "全管辖范围";
    return orgNodes.find((n) => n.id === selectedDeptId)?.deptName || "已选组织";
  }, [selectedDeptId, orgNodes]);

  const overviewRequest = useRef(0);
  const loadData = useCallback(async () => {
    const request = ++overviewRequest.current;
    setOverview(null);
    setLoading(true);
    setError("");
    try {
      const tree = await reGet<any>("cockpit/org-tree");
      if (request !== overviewRequest.current) return;
      setOrgNodes(tree?.nodes || []);
      if (mode === "overview") {
        const data = await reGet<any>("cockpit/overview", { deptId: selectedDeptId, month: periodMonth });
        if (request === overviewRequest.current) setOverview(data);
      } else if (mode === "rankings") {
        setRankings(
          await reGet<any>("cockpit/rankings", {
            deptId: selectedDeptId,
            periodType,
            month: periodMonth,
            metric: rankMetric
          })
        );
      } else if (mode === "inventory") {
        setInventory(await reGet<any>("cockpit/inventory-diagnostics"));
      } else {
        setFinanceRisk(await reGet<any>("cockpit/finance-risk"));
      }
    } catch (e: any) {
      if (request === overviewRequest.current) setError(e?.message || "加载经营看板失败，请重试");
    } finally {
      setLoading(false);
    }
  }, [mode, selectedDeptId, periodMonth, periodType, rankMetric]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadMgmtAi = async (which: "briefing" | "loss" | "risk" = mgmtAiTab) => {
    setMgmtAiTab(which);
    setMgmtAiLoading(true);
    try {
      if (which === "briefing") {
        setMgmtBriefing(
          await rePost("ai/management/briefing/generate", {
            deptId: selectedDeptId,
            month: periodMonth,
            briefingType: "MORNING"
          })
        );
      } else if (which === "loss") {
        setMgmtLoss(
          await reGet("ai/management/loss-attribution", {
            deptId: selectedDeptId,
            month: periodMonth
          })
        );
      } else {
        setMgmtRisk(await reGet("ai/management/risk-radar", { deptId: selectedDeptId }));
      }
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "加载管理 AI 参谋失败", icon: "none" });
    } finally {
      setMgmtAiLoading(false);
    }
  };

  const copyBriefingText = () => {
    const txt = mgmtBriefing?.wecomBroadcastText || mgmtBriefing?.contentMarkdown;
    if (!txt) return;
    void Taro.setClipboardData({
      data: txt,
      success: () => {
        void Taro.showToast({ title: "简报群播报稿已复制", icon: "success" });
      }
    });
  };

  return (
    <View className="mc-wrap">
      {error && (
        <View className="mc-card mc-err">
          <Text>{error}</Text>
          <Button size="mini" onClick={() => void loadData()}>
            重新读取
          </Button>
        </View>
      )}

      {(mode === "overview" || mode === "rankings") && (
        <View className="mc-filters">
          <Picker
            mode="selector"
            range={["全管辖范围", ...orgNodes.map((n) => n.deptName)]}
            value={selectedDeptId == null ? 0 : Math.max(0, orgNodes.findIndex((n) => n.id === selectedDeptId) + 1)}
            onChange={(e) => {
              const idx = Number(e.detail.value);
              setSelectedDeptId(idx === 0 ? undefined : orgNodes[idx - 1]?.id);
            }}
          >
            <View className="mc-pick">组织：{selectedDeptLabel} ⌄</View>
          </Picker>
          <Picker
            mode="date"
            fields="month"
            value={periodMonth}
            onChange={(e) => setPeriodMonth(String(e.detail.value))}
          >
            <View className="mc-pick">{periodMonth} ⌄</View>
          </Picker>
        </View>
      )}

      {mode === "rankings" && rankings && (
        <>
          <View className="mc-filters">
            <Picker
              mode="selector"
              range={PERIOD_OPTIONS.map((p) => p.label)}
              value={Math.max(0, PERIOD_OPTIONS.findIndex((p) => p.key === periodType))}
              onChange={(e) => setPeriodType(PERIOD_OPTIONS[Number(e.detail.value)].key)}
            >
              <View className="mc-pick">{PERIOD_OPTIONS.find((p) => p.key === periodType)?.label} ⌄</View>
            </Picker>
            <Picker
              mode="selector"
              range={METRIC_OPTIONS.map((m) => m.label)}
              value={Math.max(0, METRIC_OPTIONS.findIndex((m) => m.key === rankMetric))}
              onChange={(e) => setRankMetric(METRIC_OPTIONS[Number(e.detail.value)].key)}
            >
              <View className="mc-pick">按{METRIC_OPTIONS.find((m) => m.key === rankMetric)?.label} ⌄</View>
            </Picker>
          </View>
          <View className="mc-tab-row">
            <View className={`mc-tab${rankTab === "personal" ? " active" : ""}`} onClick={() => setRankTab("personal")}>
              个人榜
            </View>
            <View className={`mc-tab${rankTab === "team" ? " active" : ""}`} onClick={() => setRankTab("team")}>
              团队PK
            </View>
            <View className={`mc-tab${rankTab === "project" ? " active" : ""}`} onClick={() => setRankTab("project")}>
              热销项目
            </View>
          </View>

          {rankTab === "personal" && (
            <View className="mc-card">
              <Text className="mc-title">个人销冠榜（{rankings.periodLabel}）</Text>
              {!rankings.personalRankings?.length && <View className="mc-meta">当前周期暂无排行数据</View>}
              {(rankings.personalRankings || []).map((r: any) => (
                <View key={r.userId} className="mc-row-item">
                  <View className="mc-between">
                    <Text className="mc-strong">
                      #{r.rankNo} {r.userName} · {r.deptName}
                    </Text>
                    <Text className="mc-val-sm blue">{fmtMoney(r.signedGmv)}</Text>
                  </View>
                  <Text className="mc-meta">
                    {r.signedOrders}套 · 实收 {fmtMoney(r.cashReceived)} · 带看 {r.periodVisits} · 转化{" "}
                    {r.conversionPct}%
                  </Text>
                </View>
              ))}
            </View>
          )}

          {rankTab === "team" && (
            <View className="mc-card">
              <Text className="mc-title">团队 / 门店 PK 榜</Text>
              {!rankings.teamRankings?.length && <View className="mc-meta">当前周期暂无团队排行数据</View>}
              {(rankings.teamRankings || []).map((t: any) => (
                <View key={t.deptId} className="mc-row-item">
                  <View className="mc-between">
                    <Text className="mc-strong">
                      #{t.rankNo} {t.deptName}
                    </Text>
                    <Text className="mc-val-sm green">
                      {fmtMoney(t.signedGmv)} ({t.achievementPct}%)
                    </Text>
                  </View>
                  <Text className="mc-meta">
                    在编 {t.memberCount}人 · 人均 {fmtMoney(t.perCapitaGmv)} · {t.signedOrders}套 · 带看{" "}
                    {t.periodVisits}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {rankTab === "project" && (
            <View className="mc-card">
              <Text className="mc-title">项目热销榜</Text>
              {!rankings.projectRankings?.length && <View className="mc-meta">当前周期暂无项目成交数据</View>}
              {(rankings.projectRankings || []).map((p: any) => (
                <View key={p.projectId} className="mc-row-item">
                  <View className="mc-between">
                    <Text className="mc-strong">
                      #{p.rankNo} {p.projectName} ({p.city})
                    </Text>
                    <Text className="mc-val-sm blue">{fmtMoney(p.signedGmv)}</Text>
                  </View>
                  <Text className="mc-meta">
                    {p.signedOrders}套 · 实收 {fmtMoney(p.cashReceived)} · 去化 {p.sellThroughPct}%
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      {mode === "overview" && overview && (
        <>
          <View className="mc-card">
            <View className="mc-between" style={{ marginBottom: "8px" }}>
              <Text className="mc-title" style={{ marginBottom: 0 }}>
                管理侧 AI 经营参谋
              </Text>
              <Button size="mini" type="primary" disabled={mgmtAiLoading} onClick={() => void loadMgmtAi(mgmtAiTab)}>
                {mgmtAiLoading ? "分析中…" : "立即刷新"}
              </Button>
            </View>
            <View className="mc-tab-row">
              <View
                className={`mc-tab${mgmtAiTab === "briefing" ? " active" : ""}`}
                onClick={() => void loadMgmtAi("briefing")}
              >
                早晚会简报
              </View>
              <View
                className={`mc-tab${mgmtAiTab === "loss" ? " active" : ""}`}
                onClick={() => void loadMgmtAi("loss")}
              >
                丢单归因
              </View>
              <View
                className={`mc-tab${mgmtAiTab === "risk" ? " active" : ""}`}
                onClick={() => void loadMgmtAi("risk")}
              >
                风控雷达
              </View>
            </View>
            {mgmtAiTab === "briefing" ? (
              mgmtBriefing ? (
                <View>
                  <View className="mc-between" style={{ marginBottom: "6px" }}>
                    <Text className="mc-strong">{mgmtBriefing.title}</Text>
                    <Button size="mini" onClick={copyBriefingText}>
                      复制群发
                    </Button>
                  </View>
                  <Text className="mc-meta" style={{ whiteSpace: "pre-wrap", color: "#1e293b" }}>
                    {mgmtBriefing.contentMarkdown}
                  </Text>
                </View>
              ) : (
                <Text className="mc-meta">点击上方按钮，1 分钟自动生成本组织早晚会冲刺简报。</Text>
              )
            ) : mgmtAiTab === "loss" ? (
              mgmtLoss ? (
                <View>
                  <Text className="mc-meta" style={{ color: "#1e293b", marginBottom: "6px" }}>
                    {mgmtLoss.executiveDiagnosis}
                  </Text>
                  {(mgmtLoss.topDrivers || []).slice(0, 3).map((d: any) => (
                    <View key={d.category} className="mc-row-item">
                      <View className="mc-between">
                        <Text className="mc-strong">{d.label}</Text>
                        <Text className="mc-val-sm red">
                          {d.count}组 ({d.sharePct}%)
                        </Text>
                      </View>
                      <Text className="mc-meta">{d.correctivePlaybook}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text className="mc-meta">点击「丢单归因」分析当前停滞客户与丢单 Top 原因。</Text>
              )
            ) : mgmtRisk ? (
              <View>
                <Text className="mc-strong">
                  风控健康度：{mgmtRisk.healthScore} 分（高危 {mgmtRisk.highCount} 项）
                </Text>
                <Text className="mc-meta" style={{ marginBottom: "6px" }}>
                  {mgmtRisk.summaryHeadline}
                </Text>
                {(mgmtRisk.alerts || []).slice(0, 4).map((a: any) => (
                  <View key={a.alertCode} className="mc-row-item">
                    <Text className="mc-strong">
                      [{a.severity}] {a.title} · {a.advisorName}
                    </Text>
                    <Text className="mc-meta">{a.evidence}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text className="mc-meta">点击「风控雷达」扫描飞单、撞单、刷跟进与超期风险。</Text>
            )}
          </View>

          <View className="mc-kpi-grid">
            <View className="mc-kpi">
              <Text className="mc-label">签约 GMV</Text>
              <Text className="mc-val blue">{fmtMoney(overview.kpis.signedGmv)}</Text>
            </View>
            <View className="mc-kpi">
              <Text className="mc-label">目标达成</Text>
              <Text className="mc-val green">{overview.kpis.achievementPct}%</Text>
            </View>
            <View className="mc-kpi">
              <Text className="mc-label">当月带看</Text>
              <Text className="mc-val">{overview.kpis.periodVisits}</Text>
            </View>
            <View className="mc-kpi">
              <Text className="mc-label">逾期风险客</Text>
              <Text className="mc-val red">{overview.kpis.overdueOpportunities}</Text>
            </View>
          </View>

          {overview.childNodes?.length > 0 && (
            <View className="mc-card">
              <Text className="mc-title">下级组织 PK（点任意组织下钻）</Text>
              {overview.childNodes.map((c: any) => (
                <View key={c.deptId} className="mc-row-item" onClick={() => setSelectedDeptId(c.deptId)}>
                  <View className="mc-between">
                    <Text className="mc-strong">{c.deptName}</Text>
                    <Text className="mc-val-sm blue">
                      {fmtMoney(c.signedGmv)} ({c.achievementPct}%)
                    </Text>
                  </View>
                  <Text className="mc-meta">
                    在编 {c.memberCount}人 · 带看 {c.periodVisits} · 签约 {c.signedOrders}套 · 逾期{" "}
                    {c.overdueOpportunities}
                  </Text>
                </View>
              ))}
            </View>
          )}

          <FunnelPanel key={periodMonth + "/" + selectedDeptId} stages={overview.funnel}
            month={periodMonth} deptId={selectedDeptId} />

          {overview.memberRankings?.length > 0 && (
            <View className="mc-card">
              <Text className="mc-title">团队成员效能诊断</Text>
              {overview.memberRankings.slice(0, 15).map((m: any) => (
                <View key={m.userId} className="mc-row-item">
                  <View className="mc-between">
                    <Text className="mc-strong">
                      {m.userName} · {m.deptName}
                    </Text>
                    <Text className="mc-tag">{m.quadrantTag}</Text>
                  </View>
                  <Text className="mc-meta">
                    带看 {m.periodVisits} · 签约 {m.signedOrders} · {fmtMoney(m.signedGmv)} · 逾期{" "}
                    {m.overdueOpportunities}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      {mode === "inventory" && inventory && (
        <>
          <View className="mc-card">
            <Text className="mc-title">在售项目去化率</Text>
            {(inventory.projects || []).map((p: any) => (
              <View key={p.projectId} className="mc-row-item">
                <View className="mc-between">
                  <Text className="mc-strong">
                    {p.projectName} ({p.city})
                  </Text>
                  <Text className="mc-val-sm blue">去化 {p.sellThroughPct}%</Text>
                </View>
                <Text className="mc-meta">
                  总 {p.totalUnits} / 可售 {p.forSaleUnits} / 已签 {p.signedUnits} · 超期未核 {p.staleUnits}
                </Text>
              </View>
            ))}
          </View>
          {inventory.rejectionReasons?.length > 0 && (
            <View className="mc-card">
              <Text className="mc-title">高阻房源客户拒绝原因分布</Text>
              {inventory.rejectionReasons.map((r: any) => (
                <View key={r.reasonCode} className="mc-between mc-funnel-row">
                  <Text>{r.reasonLabel}</Text>
                  <Text className="mc-strong">{r.count} 次</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      {mode === "finance" && financeRisk && (
        <>
          <View className="mc-kpi-grid">
            <View className="mc-kpi">
              <Text className="mc-label">自销实收</Text>
              <Text className="mc-val blue">{fmtMoney(financeRisk.selfSaleCash)}</Text>
            </View>
            <View className="mc-kpi">
              <Text className="mc-label">代理费实收</Text>
              <Text className="mc-val green">{fmtMoney(financeRisk.agencyFeeCash)}</Text>
            </View>
            <View className="mc-kpi">
              <Text className="mc-label">累计退佣</Text>
              <Text className="mc-val">{fmtMoney(financeRisk.totalClawback)}</Text>
            </View>
            <View className="mc-kpi">
              <Text className="mc-label">个人待抵扣</Text>
              <Text className="mc-val red">{fmtMoney(financeRisk.pendingDeficit)}</Text>
            </View>
          </View>
          <View className="mc-card">
            <Text className="mc-title">应收账款账龄分布</Text>
            {(financeRisk.agingBuckets || []).map((b: any) => (
              <View key={b.bucketLabel} className="mc-between mc-funnel-row">
                <Text>
                  {b.bucketLabel} ({b.scheduleCount}期)
                </Text>
                <Text className="mc-strong">{fmtMoney(b.unpaidAmount)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

export default ReMobileCockpit;
