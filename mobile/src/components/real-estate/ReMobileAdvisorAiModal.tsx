import { checkProposal, type ProposalPreview } from "../../../../shared/real-estate/proposal-check";
import { hasReAction } from "@/utils/re-navigation";
import { useCallback, useEffect, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Input, ScrollView, Switch, Text, Textarea, View } from "@tarojs/components";
import { reGet, rePost, reUploadFile } from "@/utils/re-queues";
import "./mobile-extra-a.scss";

export type MobileAdvisorAiTab = "agent" | "battle" | "reply" | "crm" | "proposal" | "roleplay";

export interface ReMobileAdvisorAiModalProps {
  visible: boolean;
  initialTab?: MobileAdvisorAiTab;
  opportunityId?: number;
  callId?: number;
  customerName?: string;
  onClose?: () => void;
  onUpdateVisible?: (val: boolean) => void;
  onSynced?: () => void;
}

function fmtWan(n?: number | null): string {
  if (n == null || Number(n) <= 0) return "-";
  const v = Number(n);
  return v >= 10000 ? `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万` : `${Math.round(v)}元`;
}

function ProposalShare({ preview }: { preview: ProposalPreview }) {
  const [ids, setIds] = useState<number[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const {opportunityId, downPaymentPct, loanYears, annualRatePct} = preview;
  async function confirm() {
    setBusy(true);
    setText("");
    try {
      const fresh = await rePost<ProposalPreview & {wechatShareText: string}>(
        "ai/advisor/opportunities/" + opportunityId + "/proposal-card",
        {downPaymentPct, loanYears, annualRatePct, unitIds:ids});
      setText(checkProposal(preview,ids,fresh).wechatShareText);
    } catch (e) {
      void Taro.showToast({title: e instanceof Error ? e.message : "房态核实失败，请重新测算", icon:"none"});
    } finally {setBusy(false);}
  }
  return <View className="card">
    <Text className="lbl">选择客户想比较的房号</Text>
    <View className="btn-row">
      {preview.units.map(u => <Button key={u.unitId} size="mini" disabled={busy}
        className={ids.includes(u.unitId) ? "btn-pri" : "btn-soft"}
        onClick={() => {setText(""); setIds(ids.includes(u.unitId) ? ids.filter(id => id!==u.unitId) : [...ids,u.unitId]);}}>
        {ids.includes(u.unitId) && "✓ "}{u.projectName} · {u.unitLabel}
      </Button>)}
    </View>
    <Button className="btn-full" disabled={busy || !ids.length} onClick={() => void confirm()}>
      {busy ? "核实中…" : "核实房态与价格，生成文案"}
    </Button>
    {!!text && <>
      <Text className="quote">{text}</Text>
      <Button className="btn-full" onClick={() => void Taro.setClipboardData({data:text})}>复制试算</Button>
    </>}
  </View>;
}

export function ReMobileAdvisorAiModal({
  visible,
  initialTab,
  opportunityId,
  callId,
  customerName,
  onClose,
  onUpdateVisible,
  onSynced
}: ReMobileAdvisorAiModalProps) {
  const [tab, setTab] = useState<MobileAdvisorAiTab>(initialTab || "agent");

  // 0. AI Agent
  const [agentInput, setAgentInput] = useState("");
  const [agentPlanning, setAgentPlanning] = useState(false);
  const [agentExecuting, setAgentExecuting] = useState(false);
  const [agentPlan, setAgentPlan] = useState<any>(null);
  const [agentReceipt, setAgentReceipt] = useState<any>(null);

  // 1. Battle card
  const [battleLoading, setBattleLoading] = useState(false);
  const [battleResult, setBattleData] = useState<any>(null);
  const battleData = battleResult?.opportunityId===opportunityId ? battleResult : null;

  // 2. Reply copilot
  const [replyLoading, setReplyLoading] = useState(false);
  const [replyInput, setReplyInput] = useState("");
  const [replyScene] = useState("WECHAT");
  const [replyData, setReplyData] = useState<any>(null);

  // 3. CRM sync
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmSaving, setCrmSaving] = useState(false);
  const [crmResult, setCrmData] = useState<any>(null);
  const crmData = crmResult?.opportunityId === opportunityId ? crmResult : null;
  const [crmForm, setCrmForm] = useState({
    budgetMin: "",
    budgetMax: "",
    blockersText: "",
    schedule: false,
    nextAction: "",
    workPlanTitle: "",
    followUpSummary: "",
    createWorkPlan: false,
    writeFollowUp: false
  });

  // 4. Proposal card
  const [propLoading, setPropLoading] = useState(false);
  const [dpPct, setDpPct] = useState(20);
  const [proposalResult, setPropData] = useState<any>(null);

  // 5. Roleplay
  const [rpLoading, setRpLoading] = useState(false);
  const [rpData, setRpData] = useState<any>(null);
  const [rpInput, setRpInput] = useState("");

  const close = () => {
    onUpdateVisible?.(false);
    onClose?.();
  };

  const copyText = (txt?: string, label = "话术") => {
    if (!txt) return;
    void Taro.setClipboardData({
      data: txt,
      success: () => {
        void Taro.showToast({ title: `${label}已复制`, icon: "success" });
      }
    });
  };

  const planMobileAgent = async () => {
    if (!agentInput.trim()) {
      void Taro.showToast({ title: "请输入一句业务指令", icon: "none" });
      return;
    }
    setAgentPlanning(true);
    setAgentReceipt(null);
    try {
      const res = await rePost("ai/advisor/agent/plan", {
        instruction: agentInput.trim(),
        opportunityId
      });
      setAgentPlan(res);
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "解析指令失败", icon: "none" });
    } finally {
      setAgentPlanning(false);
    }
  };

  const toggleAgentAction = (actionId: string) => {
    setAgentPlan((prev: any) => {
      if (!prev) return prev;
      return {
        ...prev,
        actions: (prev.actions || []).map((a: any) =>
          a.actionId === actionId ? { ...a, selected: !a.selected } : a
        )
      };
    });
  };

  const executeMobileAgent = async () => {
    if (!agentPlan) return;
    const actions = (agentPlan.actions || []).map((a: any) => ({
      actionId: a.actionId,
      toolType: a.toolType,
      selected: Boolean(a.selected),
      params: a.params || {}
    }));
    if (!actions.some((a: any) => a.selected)) {
      void Taro.showToast({ title: "请至少勾选一项动作", icon: "none" });
      return;
    }
    setAgentExecuting(true);
    try {
      const receipt = await rePost("ai/advisor/agent/execute", {
        planId: agentPlan.planId,
        opportunityId: agentPlan.resolvedOpportunityId ?? opportunityId,
        actions
      });
      setAgentReceipt(receipt);
      void Taro.showToast({ title: receipt?.summary || "已执行落库", icon: "success" });
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "执行失败", icon: "none" });
    } finally {
      setAgentExecuting(false);
    }
  };

  const loadBattle = useCallback(
    async (refresh = false) => {
      if (!opportunityId) return;
      setBattleLoading(true);
      try {
        const res = await reGet<any>(
          `ai/advisor/opportunities/${opportunityId}/battle-card`,
          refresh ? { refresh: true } : undefined
        );
        setBattleData(res);
      } catch (e: any) {
        void Taro.showToast({ title: e?.message || "加载战前简报失败", icon: "none" });
      } finally {
        setBattleLoading(false);
      }
    },
    [opportunityId]
  );

  const runReplyText = async () => {
    if (!replyInput.trim()) {
      void Taro.showToast({ title: "请输入客户刚发来的原话", icon: "none" });
      return;
    }
    setReplyLoading(true);
    try {
      const res = await rePost("ai/advisor/reply-copilot", {
        opportunityId,
        customerMessage: replyInput.trim(),
        scene: replyScene
      });
      setReplyData(res);
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "生成回复失败", icon: "none" });
    } finally {
      setReplyLoading(false);
    }
  };

  const runReplyScreenshot = () => {
    void Taro.chooseImage({
      count: 1,
      sizeType: ["compressed", "original"],
      sourceType: ["album", "camera"],
      success: async (pick) => {
        const filePath = pick.tempFilePaths?.[0];
        if (!filePath) return;
        setReplyLoading(true);
        void Taro.showLoading({ title: "AI 识图生成3版回复…" });
        try {
          const form: Record<string, string> = { scene: replyScene };
          if (opportunityId) form.opportunityId = String(opportunityId);
          setReplyData(await reUploadFile<any>("ai/advisor/reply-copilot/screenshot", filePath, form));
        } catch (e: any) {
          void Taro.showToast({ title: e?.message || "截图识图失败", icon: "none" });
        } finally {
          Taro.hideLoading();
          setReplyLoading(false);
        }
      }
    });
  };

  const loadCrmPreview = useCallback(async () => {
    if (!opportunityId) return;
    setCrmLoading(true);
    try {
      const res = await reGet<any>(`ai/advisor/opportunities/${opportunityId}/crm-sync-preview`);
      setCrmData(res);
      setCrmForm({
        budgetMin: res.suggestedBudgetMin ? String(res.suggestedBudgetMin) : "",
        budgetMax: res.suggestedBudgetMax ? String(res.suggestedBudgetMax) : "",
        blockersText: res.suggestedBlockersText || "",
        schedule: false,
        nextAction: res.suggestedNextAction || "",
        workPlanTitle: res.suggestedWorkPlan?.title || "",
        followUpSummary: res.suggestedFollowUpSummary || "",
        createWorkPlan: false,
        writeFollowUp: false
      });
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "提炼CRM变更失败", icon: "none" });
    } finally {
      setCrmLoading(false);
    }
  }, [opportunityId]);

  const applyCrmSync = async () => {
    if (!opportunityId || !crmData) return;
    setCrmSaving(true);
    try {
      const res: any = await rePost(`ai/advisor/opportunities/${opportunityId}/crm-sync-apply`, {
        budgetMin: crmForm.budgetMin ? Number(crmForm.budgetMin) : null,
        budgetMax: crmForm.budgetMax ? Number(crmForm.budgetMax) : null,
        downPaymentMax: crmData.suggestedDownPaymentMax ?? null,
        monthlyPayMax: crmData.suggestedMonthlyPayMax ?? null,
        paymentMethod: crmData.suggestedPaymentMethod,
        intentLevel: crmData.suggestedIntentLevel,
        intentBasis: crmData.suggestedIntentBasis,
        blockersText: crmForm.blockersText,
        competingProjects: crmData.suggestedCompetingProjects || [],
        nextAction: crmForm.schedule ? crmForm.nextAction : undefined,
        nextActionDueAt: crmForm.schedule ? crmData.suggestedNextActionDueAt : undefined,
        preferences: crmData.newPreferences || [],
        createWorkPlan: crmForm.createWorkPlan,
        workPlan: {
          ...(crmData.suggestedWorkPlan || {}),
          title: crmForm.workPlanTitle
        },
        writeFollowUp: crmForm.writeFollowUp,
        followUpSummary: crmForm.followUpSummary
      });
      void Taro.showToast({ title: res?.message || "已一键回写CRM", icon: "success" });
      onSynced?.();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "回写失败", icon: "none" });
    } finally {
      setCrmSaving(false);
    }
  };

  const propData = proposalResult?.opportunityId === opportunityId && proposalResult?.downPaymentPct === dpPct ? proposalResult : null;
  const loadProposal = useCallback(
    async (pctOverride?: number) => {
      if (!opportunityId) return;
      const pct = pctOverride ?? dpPct;
      setPropData(null);
      setPropLoading(true);
      try {
        setPropData(
          await rePost(`ai/advisor/opportunities/${opportunityId}/proposal-card`, {
            downPaymentPct: pct,
            loanYears: 30,
            annualRatePct: 3.15
          })
        );
      } catch (e: any) {
        void Taro.showToast({ title: e?.message || "测算方案失败", icon: "none" });
      } finally {
        setPropLoading(false);
      }
    },
    [opportunityId, dpPct]
  );

  const startRoleplay = useCallback(async () => {
    setRpLoading(true);
    setRpData(null);
    setRpInput("");
    try {
      setRpData(await rePost("ai/advisor/call-roleplay", { callId, opportunityId }));
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "启动对练失败", icon: "none" });
    } finally {
      setRpLoading(false);
    }
  }, [callId, opportunityId]);

  const sendRoleplay = async () => {
    if (!rpInput.trim()) {
      void Taro.showToast({ title: "请输入你的回应话术", icon: "none" });
      return;
    }
    setRpLoading(true);
    try {
      setRpData(
        await rePost("ai/advisor/call-roleplay", {
          sessionId: rpData?.sessionId,
          callId,
          opportunityId,
          advisorReply: rpInput.trim()
        })
      );
      setRpInput("");
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "对练失败", icon: "none" });
    } finally {
      setRpLoading(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    const target: MobileAdvisorAiTab = initialTab || (opportunityId ? "battle" : "reply");
    setTab(target);
  }, [visible, initialTab, opportunityId, callId]);

  useEffect(() => {
    if (!visible) return;
    if (tab === "battle" && opportunityId && battleData?.opportunityId !== opportunityId) {
      void loadBattle(false);
    } else if (tab === "crm" && opportunityId && crmData?.opportunityId !== opportunityId) {
      void loadCrmPreview();
    } else if (tab === "proposal" && opportunityId && propData?.opportunityId !== opportunityId) {
      void loadProposal();
    } else if (
      tab === "roleplay" &&
      (!rpData || rpData.callId !== callId || rpData.opportunityId !== opportunityId)
    ) {
      void startRoleplay();
    }
  }, [visible, tab, opportunityId, callId, battleData, crmData, propData, rpData, loadBattle, loadCrmPreview, loadProposal, startRoleplay]);

  if (!visible) return null;

  return (
    <View className="mai-mask" onClick={close}>
      <View className="mai-sheet" onClick={(e) => e.stopPropagation()}>
        <View className="mai-top">
          <Text className="mai-title">顾问 AI 副驾驶{customerName ? ` · ${customerName}` : ""}</Text>
          <Button size="mini" className="mai-close" onClick={close}>
            关闭
          </Button>
        </View>

        <View className="mai-tabs">
          <Button className={`mtab${tab === "agent" ? " on" : ""}`} onClick={() => setTab("agent")}>
            AI代办
          </Button>
          <Button className={`mtab${tab === "reply" ? " on" : ""}`} onClick={() => setTab("reply")}>
            秒回外挂
          </Button>
          {opportunityId && (
            <Button className={`mtab${tab === "battle" ? " on" : ""}`} onClick={() => setTab("battle")}>
              战前卡
            </Button>
          )}
          {opportunityId && (
            <Button className={`mtab${tab === "crm" ? " on" : ""}`} onClick={() => setTab("crm")}>
              回写CRM
            </Button>
          )}
          {opportunityId && (
            <Button className={`mtab${tab === "proposal" ? " on" : ""}`} onClick={() => setTab("proposal")}>
              方案卡
            </Button>
          )}
          <Button className={`mtab${tab === "roleplay" ? " on" : ""}`} onClick={() => setTab("roleplay")}>
            客户对练
          </Button>
        </View>

        <ScrollView scrollY className="mai-body">
          {tab === "agent" && (
            <View className="sec">
              <View className="card">
                <Text className="lbl">一句话业务指令（AI 自动编排并一键落库）</Text>
                <Textarea
                  value={agentInput}
                  onInput={(e) => setAgentInput(e.detail.value)}
                  className="area"
                  placeholder="如：张先生预算提到220万，这周六下午3点看118平三房，帮我更新需求、匹配房源、安排带看并写确认微信"
                />
                <View className="btn-row">
                  <Button
                    size="mini"
                    className="btn-soft"
                    onClick={() =>
                      setAgentInput("张先生预算提到220万，周六下午3点看118平三房，更新需求、匹配房源并约带看")
                    }
                  >
                    填入示例
                  </Button>
                  <Button size="mini" className="btn-pri" disabled={agentPlanning} onClick={() => void planMobileAgent()}>
                    {agentPlanning ? "解析中…" : "生成执行方案"}
                  </Button>
                </View>
              </View>

              {agentPlan && (
                <>
                  <View className="card">
                    <Text className="strong">{agentPlan.intentSummary}</Text>
                    <Text className="sub">
                      目标客户：{agentPlan.resolvedCustomerName} · {agentPlan.aiSource}
                    </Text>
                  </View>

                  {agentPlan.matchedUnits?.length > 0 && (
                    <View className="card">
                      <Text className="lbl">匹配可售房源</Text>
                      {agentPlan.matchedUnits.map((u: any) => (
                        <View key={u.unitId} className="dm-box">
                          <Text className="strong">
                            {u.projectName} {u.unitLabel}（{fmtWan(u.totalPrice)}）
                          </Text>
                          <Text className="sub">
                            {u.layoutText} · {u.areaSqm || "-"}㎡ · 15%首付 {fmtWan(u.downPaymentEstimate)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <View className="card">
                    <Text className="lbl">待执行动作（点选开关）</Text>
                    {(agentPlan.actions || []).map((act: any) => (
                      <View key={act.actionId} className="dm-box" onClick={() => toggleAgentAction(act.actionId)}>
                        <View className="row-between">
                          <Text className="strong">
                            {act.selected ? "☑ " : "☐ "}
                            {act.title}
                          </Text>
                          <Text className="sub">{act.toolType}</Text>
                        </View>
                        <Text className="sub">{act.summary}</Text>
                      </View>
                    ))}
                    <Button className="btn-full" disabled={agentExecuting} onClick={() => void executeMobileAgent()}>
                      {agentExecuting ? "正在事务落库…" : "一键确认执行选中项"}
                    </Button>
                  </View>

                  {agentReceipt && (
                    <View className="card">
                      <Text className="strong">{agentReceipt.summary}</Text>
                      {(agentReceipt.receipts || []).map((r: any) => (
                        <Text key={r.actionId} className="sub">
                          [{r.status}] {r.message}
                        </Text>
                      ))}
                    </View>
                  )}

                  {agentPlan.draftWechatReply && (
                    <View className="card">
                      <View className="row-between">
                        <Text className="lbl">确认微信话术</Text>
                        <Button
                          size="mini"
                          className="btn-pri"
                          onClick={() => copyText(agentPlan.draftWechatReply, "确认微信")}
                        >
                          复制
                        </Button>
                      </View>
                      <Text className="quote">{agentPlan.draftWechatReply}</Text>
                    </View>
                  )}

                  {agentPlan.ragCitations?.length > 0 && (
                    <View className="card">
                      <Text className="lbl">引用企业房产知识库依据</Text>
                      {agentPlan.ragCitations.map((c: any) => (
                        <Text key={c.citationNo} className="sub">
                          [{c.citationNo}] 《{c.docName}》P{c.pageNo}：{c.excerpt}
                        </Text>
                      ))}
                    </View>
                  )}
                </>
              )}
            </View>
          )}

          {tab === "battle" && (
            <View className="sec">
              {battleLoading && !battleData ? (
                <View className="empty">正在生成30秒战前简报…</View>
              ) : battleData ? (
                <>
                  <View className="card">
                    <View className="row-between">
                      <Text className="strong">{battleData.oneLineStatus}</Text>
                    </View>
                    <Text className="sub">上回卡点：{battleData.lastStuckPoint}</Text>
                  </View>
                  <View className="card">
                    <View className="row-between">
                      <Text className="lbl">开口第一句</Text>
                      <Button size="mini" className="btn-pri" onClick={() => copyText(battleData.openingHook, "开口话术")}>
                        复制
                      </Button>
                    </View>
                    <Text className="quote">{battleData.openingHook}</Text>
                  </View>
                  {battleData.decisionMakers?.length > 0 && (
                    <View className="card">
                      <Text className="lbl">家庭决策人</Text>
                      {battleData.decisionMakers.map((m: any, i: number) => (
                        <View key={i} className="dm-box">
                          <Text className="strong">
                            {m.roleName}（{m.stance}）
                          </Text>
                          <Text className="sub">
                            在意：{m.keyFocus} ｜ 最怕：{m.fearPoint}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                  <View className="card">
                    <Text className="lbl">今日必问 3 题</Text>
                    {(battleData.threeMustAskQuestions || []).map((q: string, i: number) => (
                      <Text key={i} className="txt">
                        {i + 1}. {q}
                      </Text>
                    ))}
                  </View>
                  <View className="card">
                    <Text className="lbl">禁区红线（别提）</Text>
                    {(battleData.redLinesDoNotMention || []).map((r: string, i: number) => (
                      <Text key={i} className="txt danger">
                        • {r}
                      </Text>
                    ))}
                  </View>
                </>
              ) : null}
            </View>
          )}

          {tab === "reply" && (
            <View className="sec">
              <View className="card">
                <Text className="lbl">粘贴客户微信原话，或直接传微信截图</Text>
                <Textarea
                  value={replyInput}
                  onInput={(e) => setReplyInput(e.detail.value)}
                  className="area"
                  placeholder="如：隔壁盘便宜30万，你们凭啥这么贵？"
                />
                <View className="btn-row">
                  <Button size="mini" className="btn-pri" disabled={replyLoading} onClick={() => void runReplyText()}>
                    {replyLoading ? "生成中…" : "3秒出3版回复"}
                  </Button>
                  <Button size="mini" className="btn-soft" disabled={replyLoading} onClick={runReplyScreenshot}>
                    传微信截图识图
                  </Button>
                </View>
              </View>

              {replyData && (
                <>
                  {replyData.ragCitations?.length > 0 && (
                    <View className="card">
                      <Text className="lbl">企业房产知识库 RAG 依据</Text>
                      {replyData.ragCitations.map((c: any) => (
                        <Text key={c.citationNo} className="sub">
                          [{c.citationNo}] 《{c.docName}》P{c.pageNo} · {c.sectionTitle}
                        </Text>
                      ))}
                    </View>
                  )}
                  <View className="card">
                    <Text className="lbl">潜台词 &amp; 雷区</Text>
                    <Text className="txt">潜台词：{replyData.customerSubtext}</Text>
                    <Text className="txt danger">千万别回：{replyData.doNotSay}</Text>
                  </View>
                  {(replyData.replies || []).map((opt: any) => (
                    <View key={opt.styleKey} className="card">
                      <View className="row-between">
                        <Text className="strong">{opt.styleLabel}</Text>
                        <Button size="mini" className="btn-pri" onClick={() => copyText(opt.script, opt.styleLabel)}>
                          复制发微信
                        </Button>
                      </View>
                      <Text className="sub">{opt.strategyTip}</Text>
                      <Text className="quote">{opt.script}</Text>
                    </View>
                  ))}
                </>
              )}
            </View>
          )}

          {tab === "crm" && (
            <View className="sec">
              {crmLoading && !crmData ? (
                <View className="empty">正在从录音与微信提炼CRM变更…</View>
              ) : crmData ? (
                <View className="card">
                  <Text className="lbl">AI 自动提炼档案变更（核对后一键同步）</Text>
                  <View className="field-row">
                    <Text className="sub">预算下限(元)</Text>
                    <Input
                      value={crmForm.budgetMin}
                      onInput={(e) => setCrmForm((p) => ({ ...p, budgetMin: e.detail.value }))}
                      className="inp"
                      type="number"
                    />
                  </View>
                  <View className="field-row">
                    <Text className="sub">预算上限(元)</Text>
                    <Input
                      value={crmForm.budgetMax}
                      onInput={(e) => setCrmForm((p) => ({ ...p, budgetMax: e.detail.value }))}
                      className="inp"
                      type="number"
                    />
                  </View>
                  <Text className="sub">核心卡点</Text>
                  <Input
                    value={crmForm.blockersText}
                    onInput={(e) => setCrmForm((p) => ({ ...p, blockersText: e.detail.value }))}
                    className="inp"
                  />
                  <View><Switch checked={crmForm.schedule} onChange={e => setCrmForm({...crmForm, schedule:e.detail.value})} />
                    <Text className="sub">新增回访（保留已有约定）　{crmData.suggestedNextActionDueAt}</Text></View>
                  <Input disabled={!crmForm.schedule}
                    value={crmForm.nextAction}
                    onInput={(e) => setCrmForm((p) => ({ ...p, nextAction: e.detail.value }))}
                    className="inp"
                  />
                  <View><Switch checked={crmForm.createWorkPlan} onChange={e => setCrmForm({...crmForm, createWorkPlan:e.detail.value})} />
                    <Text className="sub">另建个人计划　{crmData.suggestedWorkPlan?.scheduledStartAt}</Text></View>
                  <Input disabled={!crmForm.createWorkPlan}
                    value={crmForm.workPlanTitle}
                    onInput={(e) => setCrmForm((p) => ({ ...p, workPlanTitle: e.detail.value }))}
                    className="inp"
                  />
                  <View><Switch checked={crmForm.writeFollowUp} onChange={e => setCrmForm({...crmForm, writeFollowUp:e.detail.value})} />
                    <Text className="sub">存为内部备注，不计有效沟通</Text></View>
                  <Textarea disabled={!crmForm.writeFollowUp}
                    value={crmForm.followUpSummary}
                    onInput={(e) => setCrmForm((p) => ({ ...p, followUpSummary: e.detail.value }))}
                    className="area"
                  />
                  {(!hasReAction("update") || !hasReAction("followup")) && <Text className="sub">保存档案需要跟进和修改权限</Text>}
                  <Button className="btn-full" disabled={crmSaving || !hasReAction("update") || !hasReAction("followup")} onClick={() => void applyCrmSync()}>
                    {crmSaving ? "正在写入CRM…" : "确认保存所选内容"}
                  </Button>
                </View>
              ) : null}
            </View>
          )}

          {tab === "proposal" && (
            <View className="sec">
              <View className="card">
                <View className="btn-row">
                  {[15, 20, 30].map((p) => (
                    <Button
                      key={p}
                      disabled={propLoading}
                      size="mini"
                      className={`pill${dpPct === p ? " on" : ""}`}
                      onClick={() => {
                        setDpPct(p);
                        if (dpPct === p) void loadProposal(p);
                      }}
                    >
                      {p}%首付
                    </Button>
                  ))}
                </View>
              </View>
              {propLoading && !propData ? (
                <View className="empty">正在拉取销控测算专属置业方案…</View>
              ) : propData ? (
                <>
                  <View className="card">
                    <Text className="strong">{propData.headline}</Text>
                    <Text className="sub">首付 {propData.downPaymentPct}% · {propData.loanYears} 年 · 假设年利率 {propData.annualRatePct}%</Text>
                    <Text className="txt">{propData.tailoredPitch}</Text>
                    {(propData.units || []).map((u: any) => (
                      <View key={u.unitId} className="dm-box">
                        <Text className="strong">
                          {u.projectName} {u.unitLabel} · {fmtWan(u.totalPrice)}
                        </Text>
                        <Text className="sub">
                          {u.layoutText} {u.areaSqm || "-"}㎡ ｜ 首付 {fmtWan(u.downPaymentAmount)} ｜ 月供 ¥
                          {u.monthlyPayment}
                        </Text>
                      </View>
                    ))}
                  </View>
                  <ProposalShare key={JSON.stringify(propData)} preview={propData}/>
                </>
              ) : null}
            </View>
          )}

          {tab === "roleplay" && (
            <View className="sec">
              {rpLoading && !rpData ? (
                <View className="empty">正在还原真实客户抗性开局…</View>
              ) : rpData ? (
                <>
                  <View className="card">
                    <View className="row-between">
                      <Text className="strong">{rpData.personaTitle}</Text>
                      {rpData.roundNo > 0 && (
                        <Text className="win">
                          {rpData.passed ? `通关 ${rpData.coachScore}分` : `${rpData.coachScore}分`}
                        </Text>
                      )}
                    </View>
                    <Text className="sub">{rpData.scenarioBrief}</Text>
                  </View>
                  <View className="card">
                    {(rpData.history || []).map((h: any, i: number) => (
                      <View key={i} className={`rp-turn${h.role === "advisor" ? " adv" : " buyer"}`}>
                        <Text className="sub">
                          {h.role === "buyer" ? "真实客户" : `我${h.score != null ? ` (${h.score}分)` : ""}`}
                        </Text>
                        <Text className="txt">{h.content}</Text>
                      </View>
                    ))}
                  </View>
                  {rpData.championCounterScript && (
                    <View className="card">
                      <View className="row-between">
                        <Text className="lbl">销冠示范回击</Text>
                        <Button
                          size="mini"
                          className="btn-soft"
                          onClick={() => copyText(rpData.championCounterScript, "销冠示范回击")}
                        >
                          复制
                        </Button>
                      </View>
                      <Text className="quote">{rpData.championCounterScript}</Text>
                    </View>
                  )}
                  <View className="card">
                    <Textarea
                      value={rpInput}
                      onInput={(e) => setRpInput(e.detail.value)}
                      className="area"
                      placeholder="输入你的现场回击话术（≥80分通关）…"
                    />
                    <Button className="btn-full" disabled={rpLoading} onClick={() => void sendRoleplay()}>
                      {rpLoading ? "AI 教练评分中…" : "发送回击并评分"}
                    </Button>
                  </View>
                </>
              ) : null}
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

export default ReMobileAdvisorAiModal;
