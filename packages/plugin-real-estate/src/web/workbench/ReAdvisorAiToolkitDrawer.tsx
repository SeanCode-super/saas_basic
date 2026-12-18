import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Mic,
  MicOff,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Upload
} from "lucide-react";
import {
  Button,
  Input,
  SegmentedTabs,
  Select,
  StatusBadge,
  Switch,
  Textarea,
  WorkspaceDrawer
} from "@saas-basics/ui";
import {
  applyAdvisorCrmSync,
  executeAdvisorAgent,
  generateAdvisorProposalCard,
  getAdvisorBattleCard,
  getLatestOpportunityShare,
  getReKnowledgeStatus,
  listAdvisorAgentHistory,
  planAdvisorAgent,
  previewAdvisorCrmSync,
  runAdvisorCallRoleplay,
  runAdvisorReplyCopilotScreenshot,
  searchReKnowledge,
  streamAdvisorReplyCopilot,
  syncReKnowledgeBase,
  type AdvisorProposalCardResponse,
  type AgentExecuteResponse,
  type AgentHistoryItem,
  type AgentPlanResponse,
  type BattleCardResponse,
  type CallRoleplayResponse,
  type CrmSyncPreferenceCandidate,
  type CrmSyncPreviewResponse,
  type KnowledgeStatusResponse,
  type RagCitationItem,
  type ReplyCopilotResponse
} from "../../api";
import { ReMicroMotionBadge } from "../components/ReMicroMotionBadge";
import {
  copyTextWithToast,
  dispatchReBadgesUpdate,
  extractErrMsg,
  useWorkbenchAuth
} from "./_workbenchHelpers";
import { ReSalesPosterDialog, type PosterPayload } from "./_ReSalesPosterDialog";
import "./workbench.css";

export type AdvisorAiTab = "agent" | "battle" | "reply" | "crm" | "proposal" | "roleplay";

export interface ReAdvisorAiToolkitDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: AdvisorAiTab;
  opportunityId?: number;
  callId?: number;
  customerName?: string;
  onSynced?: () => void;
}

const AGENT_EXAMPLES = [
  "张先生刚微信说预算提到220万，想这周六下午3点看118平三房，帮我更新需求、匹配房源、安排带看并拟好确认微信",
  "新建客户王女士 13812345678，预算180-230万刚需三房，明天上午10点回访并查一下首付契税政策",
  "刚通完电话客户接受总价但担心临路噪音和首付压力，帮我记跟进、查政策与隔音话术并约周日上午10点复看"
];

const REPLY_QUICK_SAMPLES = [
  "隔壁盘同面积便宜30万，你们凭啥这么贵？",
  "现在首套首付最低多少？118平契税交几个点？",
  "5号楼靠主路晚上会不会太吵？我回家跟老婆商量下。"
];

function fmtWan(n?: number | null): string {
  if (n == null || n <= 0) return "-";
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return `${Math.round(n)}元`;
}

export function ReAdvisorAiToolkitDrawer({
  open,
  onOpenChange,
  initialTab,
  opportunityId,
  callId,
  customerName,
  onSynced
}: ReAdvisorAiToolkitDrawerProps) {
  const navigate = useNavigate();
  const { currentUser } = useWorkbenchAuth();
  const [activeTab, setActiveTab] = useState<AdvisorAiTab>(initialTab || "agent");
  const [posterVisible, setPosterVisible] = useState(false);
  const [posterPayload, setPosterPayload] = useState<PosterPayload | null>(null);

  // ==================== 0. 企业房产知识库 RAG 状态 & 检索 ====================
  const [kbStatus, setKbStatus] = useState<KnowledgeStatusResponse | null>(null);
  const [kbSyncing, setKbSyncing] = useState(false);
  const [kbSearchOpen, setKbSearchOpen] = useState(false);
  const [kbQuery, setKbQuery] = useState("");
  const [kbSearching, setKbSearching] = useState(false);
  const [kbHits, setKbHits] = useState<RagCitationItem[]>([]);

  const loadKbStatus = useCallback(async () => {
    try {
      setKbStatus(await getReKnowledgeStatus());
    } catch {
      // ignore
    }
  }, []);

  const handleSyncKb = async () => {
    setKbSyncing(true);
    try {
      const res = await syncReKnowledgeBase();
      setKbStatus(res);
      toast.success(res.message || "房产政策与话术知识库已同步");
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "同步知识库失败"));
    } finally {
      setKbSyncing(false);
    }
  };

  const handleSearchKb = async () => {
    if (!kbQuery.trim()) return;
    setKbSearching(true);
    try {
      setKbHits(await searchReKnowledge(kbQuery.trim(), 5));
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "检索知识库失败"));
    } finally {
      setKbSearching(false);
    }
  };

  // ==================== 0B. 一句话 Tool-Calling 自主执行 Agent ====================
  const [agentInput, setAgentInput] = useState("");
  const [agentPlanning, setAgentPlanning] = useState(false);
  const [agentExecuting, setAgentExecuting] = useState(false);
  const [agentPlan, setAgentPlan] = useState<AgentPlanResponse | null>(null);
  const [agentReceipt, setAgentReceipt] = useState<AgentExecuteResponse | null>(null);
  const [agentHistory, setAgentHistory] = useState<AgentHistoryItem[]>([]);
  const [voiceListening, setVoiceListening] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const speechRecRef = useRef<any>(null);

  const toggleVoiceDictation = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechCtor) {
      toast.info("当前浏览器不支持网页语音识别，可直接粘贴语音转文字或打字输入");
      return;
    }
    if (voiceListening && speechRecRef.current) {
      speechRecRef.current.stop();
      setVoiceListening(false);
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = "zh-CN";
    rec.continuous = false;
    rec.interimResults = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setAgentInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setVoiceListening(false);
      toast.warning("语音识别未捕获到清晰音频，请重试或直接输入文字");
    };
    rec.onend = () => setVoiceListening(false);
    speechRecRef.current = rec;
    setVoiceListening(true);
    rec.start();
  };

  const loadAgentHistory = useCallback(async () => {
    try {
      setAgentHistory(await listAdvisorAgentHistory());
    } catch {
      // ignore
    }
  }, []);

  const runAgentPlan = async () => {
    if (!agentInput.trim()) {
      toast.warning("请输入一句话业务指令");
      return;
    }
    setAgentPlanning(true);
    setAgentReceipt(null);
    try {
      const plan = await planAdvisorAgent({
        instruction: agentInput.trim(),
        opportunityId
      });
      setAgentPlan(plan);
      void loadAgentHistory();
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "解析 AI 代办指令失败"));
    } finally {
      setAgentPlanning(false);
    }
  };

  const toggleAgentAction = (actionId: string, selected: boolean) => {
    setAgentPlan((prev) =>
      prev
        ? {
            ...prev,
            actions: prev.actions.map((a) => (a.actionId === actionId ? { ...a, selected } : a))
          }
        : prev
    );
  };

  const runAgentExecute = async () => {
    if (!agentPlan) return;
    const checked = agentPlan.actions.filter((a) => a.selected);
    if (!checked.length) {
      toast.warning("请至少勾选一项要执行的动作");
      return;
    }
    setAgentExecuting(true);
    try {
      const receipt = await executeAdvisorAgent({
        planId: agentPlan.planId,
        opportunityId: agentPlan.resolvedOpportunityId ?? opportunityId,
        actions: agentPlan.actions.map((a) => ({
          actionId: a.actionId,
          toolType: a.toolType,
          selected: a.selected,
          params: a.params
        }))
      });
      setAgentReceipt(receipt);
      toast.success(receipt.summary);
      onSynced?.();
      void dispatchReBadgesUpdate();
      void loadAgentHistory();
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "执行 AI 代办失败"));
    } finally {
      setAgentExecuting(false);
    }
  };

  const jumpFromReceipt = (path?: string) => {
    if (!path) return;
    onOpenChange(false);
    navigate(path);
  };

  // ==================== 1. 30 秒战前简报 ====================
  const [battleLoading, setBattleLoading] = useState(false);
  const [battleData, setBattleData] = useState<BattleCardResponse | null>(null);

  const loadBattleCard = useCallback(
    async (refresh = false) => {
      if (!opportunityId) return;
      setBattleLoading(true);
      try {
        setBattleData(await getAdvisorBattleCard(opportunityId, refresh));
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "加载30秒战前简报失败"));
      } finally {
        setBattleLoading(false);
      }
    },
    [opportunityId]
  );

  // ==================== 2. 事中·微信/谈单秒回外挂（SSE 流式 + RAG 引用） ====================
  const [replyLoading, setReplyLoading] = useState(false);
  const [replyStreaming, setReplyStreaming] = useState(false);
  const [replyStreamStage, setReplyStreamStage] = useState("");
  const [replyStreamText, setReplyStreamText] = useState("");
  const [replyStreamCitations, setReplyStreamCitations] = useState<RagCitationItem[]>([]);
  const replyAbortRef = useRef<AbortController | null>(null);

  const [replyMode, setReplyMode] = useState<"text" | "screenshot">("text");
  const [replyScene, setReplyScene] = useState("WECHAT");
  const [replyInput, setReplyInput] = useState("");
  const [replyImageFile, setReplyImageFile] = useState<File | null>(null);
  const [replyImagePreview, setReplyImagePreview] = useState("");
  const [replyData, setReplyData] = useState<ReplyCopilotResponse | null>(null);

  const stopReplyStream = useCallback(() => {
    if (replyAbortRef.current) {
      replyAbortRef.current.abort();
      replyAbortRef.current = null;
    }
    setReplyStreaming(false);
    setReplyLoading(false);
  }, []);

  useEffect(() => {
    return () => {
      stopReplyStream();
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [stopReplyStream]);

  useEffect(() => {
    return () => {
      if (replyImagePreview) URL.revokeObjectURL(replyImagePreview);
    };
  }, [replyImagePreview]);

  const onPickReplyImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setReplyImageFile(f);
    if (replyImagePreview) URL.revokeObjectURL(replyImagePreview);
    setReplyImagePreview(f ? URL.createObjectURL(f) : "");
  };

  const runReplyCopilot = async () => {
    stopReplyStream();
    if (replyMode === "screenshot") {
      if (!replyImageFile) {
        toast.warning("请先上传客户发来的微信截图");
        return;
      }
      setReplyLoading(true);
      try {
        const fd = new FormData();
        fd.append("file", replyImageFile);
        if (opportunityId) fd.append("opportunityId", String(opportunityId));
        fd.append("scene", replyScene);
        const res = await runAdvisorReplyCopilotScreenshot(fd);
        setReplyData(res);
        setReplyStreamCitations(res?.ragCitations || []);
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "生成秒回建议失败"));
      } finally {
        setReplyLoading(false);
      }
      return;
    }

    if (!replyInput.trim()) {
      toast.warning("请粘贴或输入客户刚刚发来的原话");
      return;
    }

    setReplyStreaming(true);
    setReplyLoading(true);
    setReplyStreamStage("正在连接 AI 流式引擎并检索企业房产知识库…");
    setReplyStreamText("");
    setReplyStreamCitations([]);
    setReplyData(null);
    const controller = new AbortController();
    replyAbortRef.current = controller;

    try {
      await streamAdvisorReplyCopilot(
        {
          opportunityId,
          customerMessage: replyInput.trim(),
          scene: replyScene
        },
        {
          onStatus: (p) => {
            if (p?.message) setReplyStreamStage(p.message);
          },
          onCitations: (p) => {
            setReplyStreamCitations((p?.citations || []) as RagCitationItem[]);
          },
          onDelta: (chunk) => {
            setReplyStreamText((prev) => prev + chunk);
          },
          onResult: (res) => {
            setReplyData(res);
            if (res?.ragCitations?.length) {
              setReplyStreamCitations(res.ragCitations);
            }
          },
          onError: (msg) => {
            toast.error(msg || "流式生成中断");
          },
          onDone: () => {
            setReplyStreamStage("");
          }
        },
        controller.signal
      );
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== "AbortError") {
        toast.error(extractErrMsg(e, "流式生成回复失败"));
      }
    } finally {
      setReplyStreaming(false);
      setReplyLoading(false);
      replyAbortRef.current = null;
    }
  };

  // ==================== 3. 事后·零打字一键回写 CRM ====================
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmApplying, setCrmApplying] = useState(false);
  const [crmPreview, setCrmPreview] = useState<CrmSyncPreviewResponse | null>(null);
  const [crmForm, setCrmForm] = useState<{
    budgetMin?: number;
    budgetMax?: number;
    downPaymentMax?: number;
    monthlyPayMax?: number;
    paymentMethod: string;
    intentLevel: number;
    intentBasis: string;
    blockersText: string;
    nextAction: string;
    nextActionDueAt: string;
    createWorkPlan: boolean;
    workPlanTitle: string;
    workPlanDate: string;
    workPlanTime: string;
    workPlanPriority: string;
    writeFollowUp: boolean;
    followUpSummary: string;
    preferences: CrmSyncPreferenceCandidate[];
  }>({
    paymentMethod: "MORTGAGE",
    intentLevel: 4,
    intentBasis: "",
    blockersText: "",
    nextAction: "",
    nextActionDueAt: "",
    createWorkPlan: true,
    workPlanTitle: "",
    workPlanDate: "",
    workPlanTime: "",
    workPlanPriority: "HIGH",
    writeFollowUp: true,
    followUpSummary: "",
    preferences: []
  });

  const loadCrmSyncPreview = useCallback(async () => {
    if (!opportunityId) return;
    setCrmLoading(true);
    try {
      const res = await previewAdvisorCrmSync(opportunityId);
      setCrmPreview(res);
      setCrmForm({
        budgetMin: res.suggestedBudgetMin ?? res.currentBudgetMin,
        budgetMax: res.suggestedBudgetMax ?? res.currentBudgetMax,
        downPaymentMax: res.suggestedDownPaymentMax,
        monthlyPayMax: res.suggestedMonthlyPayMax,
        paymentMethod: res.suggestedPaymentMethod || "MORTGAGE",
        intentLevel: res.suggestedIntentLevel || 3,
        intentBasis: res.suggestedIntentBasis || "",
        blockersText: res.suggestedBlockersText || "",
        nextAction: res.suggestedNextAction || "",
        nextActionDueAt: res.suggestedNextActionDueAt || "",
        createWorkPlan: true,
        workPlanTitle: res.suggestedWorkPlan?.title || "",
        workPlanDate: res.suggestedWorkPlan?.planDate || "",
        workPlanTime: res.suggestedWorkPlan?.scheduledStartAt || "",
        workPlanPriority: res.suggestedWorkPlan?.priority || "HIGH",
        writeFollowUp: true,
        followUpSummary: res.suggestedFollowUpSummary || "",
        preferences: (res.newPreferences || []).map((p) => ({ ...p }))
      });
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "提取 CRM 自动回写建议失败"));
    } finally {
      setCrmLoading(false);
    }
  }, [opportunityId]);

  const submitCrmSync = async () => {
    if (!opportunityId) return;
    setCrmApplying(true);
    try {
      const res = await applyAdvisorCrmSync(opportunityId, {
        budgetMin: crmForm.budgetMin ?? null,
        budgetMax: crmForm.budgetMax ?? null,
        downPaymentMax: crmForm.downPaymentMax ?? null,
        monthlyPayMax: crmForm.monthlyPayMax ?? null,
        paymentMethod: crmForm.paymentMethod,
        intentLevel: crmForm.intentLevel,
        intentBasis: crmForm.intentBasis,
        blockersText: crmForm.blockersText,
        competingProjects: crmPreview?.suggestedCompetingProjects || [],
        nextAction: crmForm.nextAction,
        nextActionDueAt: crmForm.nextActionDueAt,
        preferences: crmForm.preferences,
        createWorkPlan: crmForm.createWorkPlan,
        workPlan: {
          title: crmForm.workPlanTitle,
          taskType: crmPreview?.suggestedWorkPlan?.taskType || "FOLLOW_UP",
          planDate: crmForm.workPlanDate,
          scheduledStartAt: crmForm.workPlanTime,
          priority: crmForm.workPlanPriority
        },
        writeFollowUp: crmForm.writeFollowUp,
        followUpSummary: crmForm.followUpSummary
      });
      toast.success(res.message);
      onSynced?.();
      void dispatchReBadgesUpdate();
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "回写 CRM 失败"));
    } finally {
      setCrmApplying(false);
    }
  };

  // ==================== 4. 专属算价对比方案卡 ====================
  const [propLoading, setPropLoading] = useState(false);
  const [propForm, setPropForm] = useState({
    downPaymentPct: 20,
    loanYears: 30,
    annualRatePct: 3.15
  });
  const [propData, setPropData] = useState<AdvisorProposalCardResponse | null>(null);

  const loadProposalCard = useCallback(
    async (override?: { downPaymentPct: number; loanYears: number; annualRatePct: number }) => {
      if (!opportunityId) return;
      setPropLoading(true);
      try {
        setPropData(await generateAdvisorProposalCard(opportunityId, override ?? propForm));
      } catch (e: unknown) {
        toast.error(extractErrMsg(e, "生成专属算价方案卡失败"));
      } finally {
        setPropLoading(false);
      }
    },
    [opportunityId, propForm]
  );

  const openProposalPoster = async () => {
    if (!propData) return;
    const topUnit = propData.units?.[0];
    let publicUrl = "";
    if (opportunityId) {
      try {
        const latest = await getLatestOpportunityShare(opportunityId);
        if (latest?.shareToken) {
          publicUrl = `${window.location.origin}/public/re-share/${latest.shareToken}`;
        }
      } catch {
        // ignore
      }
    }
    if (!publicUrl) {
      publicUrl = `${window.location.origin}/public/re-floor-plan/2${currentUser?.userId ? `?advisor=${currentUser.userId}` : ""}`;
    }
    setPosterPayload({
      kind: "PROPOSAL",
      projectName: topUnit?.projectName || "专属置业精选方案",
      headline: propData.headline || "一对一专属算价对比方案",
      priceLabel: topUnit ? `参考总价 ${fmtWan(topUnit.totalPrice)} · 首付 ${fmtWan(topUnit.downPaymentAmount)}` : undefined,
      metrics: topUnit
        ? [
            { label: "首推房号", value: topUnit.unitLabel },
            { label: "户型面积", value: `${topUnit.layoutText || "-"} ${topUnit.areaSqm || ""}㎡` },
            { label: "参考首付", value: fmtWan(topUnit.downPaymentAmount) },
            { label: "参考月供", value: `¥${Number(topUnit.monthlyPayment || 0).toLocaleString()}` }
          ]
        : [
            { label: "首付比例", value: `${propData.downPaymentPct}%` },
            { label: "贷款年限", value: `${propData.loanYears}年` },
            { label: "按揭利率", value: `${propData.annualRatePct}%` }
          ],
      highlights: (propData.competitorEdge || []).slice(0, 4),
      pitchSummary: propData.tailoredPitch || propData.wechatShareText,
      advisorName: propData.advisorName,
      shareUrl: publicUrl
    });
    setPosterVisible(true);
  };

  // ==================== 5. 基于真实录音的 AI 刁钻客户对练 ====================
  const [rpLoading, setRpLoading] = useState(false);
  const [rpData, setRpData] = useState<CallRoleplayResponse | null>(null);
  const [rpInput, setRpInput] = useState("");

  const startRealRoleplay = useCallback(async () => {
    setRpLoading(true);
    setRpData(null);
    setRpInput("");
    try {
      setRpData(await runAdvisorCallRoleplay({ callId, opportunityId }));
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "启动真实客户对练失败"));
    } finally {
      setRpLoading(false);
    }
  }, [callId, opportunityId]);

  const sendRoleplayTurn = async () => {
    if (!rpInput.trim()) {
      toast.warning("请输入你的实战回击话术");
      return;
    }
    setRpLoading(true);
    try {
      const next = await runAdvisorCallRoleplay({
        sessionId: rpData?.sessionId,
        callId,
        opportunityId,
        advisorReply: rpInput.trim()
      });
      setRpData(next);
      setRpInput("");
    } catch (e: unknown) {
      toast.error(extractErrMsg(e, "对练评分失败"));
    } finally {
      setRpLoading(false);
    }
  };

  const triggerTabLoad = useCallback(
    (tab: AdvisorAiTab) => {
      if (!kbStatus) void loadKbStatus();
      if (tab === "agent") {
        void loadAgentHistory();
      } else if (tab === "battle" && opportunityId && battleData?.opportunityId !== opportunityId) {
        void loadBattleCard(false);
      } else if (tab === "crm" && opportunityId && crmPreview?.opportunityId !== opportunityId) {
        void loadCrmSyncPreview();
      } else if (tab === "proposal" && opportunityId && propData?.opportunityId !== opportunityId) {
        void loadProposalCard();
      } else if (
        tab === "roleplay" &&
        (!rpData || rpData.callId !== callId || rpData.opportunityId !== opportunityId)
      ) {
        void startRealRoleplay();
      }
    },
    [
      battleData?.opportunityId,
      callId,
      crmPreview?.opportunityId,
      kbStatus,
      loadAgentHistory,
      loadBattleCard,
      loadCrmSyncPreview,
      loadKbStatus,
      loadProposalCard,
      opportunityId,
      propData?.opportunityId,
      rpData,
      startRealRoleplay
    ]
  );

  useEffect(() => {
    if (!open) {
      stopReplyStream();
      return;
    }
    const nextTab: AdvisorAiTab = initialTab || (opportunityId ? "battle" : "agent");
    setActiveTab(nextTab);
    triggerTabLoad(nextTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, opportunityId, callId]);

  const handleTabChange = (next: AdvisorAiTab) => {
    setActiveTab(next);
    if (open) triggerTabLoad(next);
  };

  const drawerTitle = useMemo(() => {
    const who = customerName ? ` · ${customerName}` : "";
    return `顾问 AI 实战副驾驶${who}`;
  }, [customerName]);

  const activeCitations =
    replyData?.ragCitations?.length ? replyData.ragCitations : replyStreamCitations;

  return (
    <>
      <WorkspaceDrawer
        open={open}
        onOpenChange={onOpenChange}
        title={drawerTitle}
        width="760px"
      >
        <div className="re-tk-root">
          {/* 顶部企业知识库 RAG 挂载状态条 + 快速语义检索 */}
          <div className="space-y-2">
            <div className="re-tk-kb-bar">
              <div className="re-tk-kb-bar-left">
                {kbStatus?.ready ? (
                  <ReMicroMotionBadge variant="live-dot" />
                ) : (
                  <span className="re-tk-kb-dot" />
                )}
                <BookOpen className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span className="truncate">
                  {kbStatus?.ready
                    ? `已挂载企业 RAG 知识库（${kbStatus.docCount} 份文档 / ${kbStatus.chunkCount} 切片）`
                    : "连接企业知识库…"}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="link"
                  size="xs"
                  onClick={() => setKbSearchOpen((v) => !v)}
                >
                  <Search className="h-3 w-3" />
                  {kbSearchOpen ? "收起检索" : "直查知识库"}
                </Button>
                <Button
                  variant="link"
                  size="xs"
                  loading={kbSyncing}
                  onClick={() => void handleSyncKb()}
                >
                  <RefreshCw className="h-3 w-3" />
                  刷新索引
                </Button>
              </div>
            </div>

            {kbSearchOpen && (
              <div className="re-tk-card space-y-2">
                <div className="flex gap-2">
                  <Input
                    value={kbQuery}
                    placeholder="输入首付比例、契税、学区或抗性关键词直接检索企业知识库…"
                    onChange={(e) => setKbQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSearchKb();
                    }}
                  />
                  <Button variant="primary" size="sm" loading={kbSearching} onClick={() => void handleSearchKb()}>
                    检索
                  </Button>
                </div>
                {kbHits.length > 0 && (
                  <div className="re-tk-rag-list">
                    {kbHits.map((c) => (
                      <div key={`${c.citationNo}-${c.docName}`} className="re-tk-rag-item">
                        <div className="re-tk-rag-head">
                          <span className="re-tk-rag-no">[{c.citationNo}]</span>
                          <strong>《{c.docName}》</strong>
                          <span className="re-tk-sub">P{c.pageNo} · {c.sectionTitle}</span>
                        </div>
                        <div className="re-tk-rag-excerpt">{c.excerpt}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 顶部 6 模式切换 */}
          <SegmentedTabs<AdvisorAiTab>
            size="sm"
            value={activeTab}
            onChange={handleTabChange}
            options={[
              { label: "一句话AI代办", value: "agent" },
              { label: "话术助手", value: "reply" },
              { label: "跟进速览", value: "battle", disabled: !opportunityId },
              { label: "零打字回写", value: "crm", disabled: !opportunityId },
              { label: "算价方案卡", value: "proposal", disabled: !opportunityId },
              { label: "实战对练", value: "roleplay" }
            ]}
          />

          {/* ==================== 0. 一句话 / 语音 Tool-Calling 自主执行 Agent ==================== */}
          {activeTab === "agent" && (
            <div className="re-tk-pane">
              <div className="re-tk-card">
                <div className="re-tk-head">
                  <span className="re-tk-lbl inline-flex items-center gap-1.5" style={{ marginBottom: 0 }}>
                    <Bot className="h-3.5 w-3.5 text-blue-600" />
                    一句话指令 · AI 自动编排并一键落库
                  </span>
                  <Button
                    size="xs"
                    variant={voiceListening ? "danger" : "outline"}
                    onClick={toggleVoiceDictation}
                  >
                    {voiceListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {voiceListening ? "停止口述…" : "语音口述"}
                  </Button>
                </div>
                <Textarea
                  rows={3}
                  value={agentInput}
                  placeholder="例如：张先生刚说预算提到220万，想这周六下午3点看118平三房，帮我更新需求、匹配房源、安排带看并拟好确认微信…"
                  onChange={(e) => setAgentInput(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      void runAgentPlan();
                    }
                  }}
                />
                <div className="re-tk-sample-pills">
                  {AGENT_EXAMPLES.map((s, idx) => (
                    <Button key={idx} size="xs" variant="outline" onClick={() => setAgentInput(s)}>
                      场景示例{idx + 1}
                    </Button>
                  ))}
                  <Button
                    variant="primary"
                    size="xs"
                    className="ml-auto"
                    loading={agentPlanning}
                    onClick={() => void runAgentPlan()}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    解析并生成执行方案
                  </Button>
                </div>
              </div>

              {agentPlanning && (
                <div className="re-tk-card is-stream">
                  <div className="re-tk-head" style={{ marginBottom: 0 }}>
                    <span className="text-xs font-semibold text-blue-700">
                      正在解析指令、匹配可售房源并编排执行步骤…
                    </span>
                    <ReMicroMotionBadge variant="ai-wave" label="规划中" />
                  </div>
                </div>
              )}

              {agentPlan && (
                <>
                  <div className="re-tk-approval-bar">
                    <div>
                      <div className="re-tk-title">{agentPlan.intentSummary}</div>
                      <div className="re-tk-sub">
                        目标客户：{agentPlan.resolvedCustomerName}
                        {agentPlan.willCreateNewCustomer
                          ? "（将自动新建客户档案）"
                          : agentPlan.resolvedOpportunityId
                            ? `（机会 #${agentPlan.resolvedOpportunityId}）`
                            : ""}
                        {" · "}引擎：{agentPlan.aiSource}
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={agentExecuting}
                      onClick={() => void runAgentExecute()}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      确认执行（{agentPlan.actions.filter((a) => a.selected).length} 项）
                    </Button>
                  </div>

                  {agentPlan.matchedUnits?.length > 0 && (
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">已实时筛选高匹配可售房源</div>
                      {agentPlan.matchedUnits.map((u) => (
                        <div key={u.unitId} className="re-tk-unit-row">
                          <div>
                            <strong>
                              {u.projectName} {u.unitLabel}
                            </strong>
                            <span className="re-tk-sub ml-2">
                              {u.layoutText} · {u.areaSqm || "-"}㎡ · {u.matchReason}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <strong>{fmtWan(u.totalPrice)}</strong>
                            <div className="re-tk-sub">
                              15%首付 {fmtWan(u.downPaymentEstimate)} · 月供 ¥
                              {Number(u.monthlyEstimate || 0).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="re-tk-card">
                    <div className="re-tk-lbl">待确认执行动作清单（勾选后事务落库）</div>
                    <div className="re-tk-trace-list">
                      {agentPlan.actions.map((act) => (
                        <div
                          key={act.actionId}
                          className={`re-tk-trace-item ${act.selected ? "is-selected" : ""}`}
                        >
                          <span className={`re-tk-trace-dot ${act.selected ? "is-ready" : ""}`} />
                          <input
                            type="checkbox"
                            className="mt-1 cursor-pointer accent-blue-600"
                            checked={act.selected}
                            onChange={(e) => toggleAgentAction(act.actionId, e.target.checked)}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="re-tk-head" style={{ marginBottom: 2 }}>
                              <strong className="text-[13px]">{act.title}</strong>
                              <StatusBadge tone="neutral">{act.toolType}</StatusBadge>
                            </div>
                            <div className="re-tk-sub">{act.summary}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {agentReceipt && (
                    <div className="re-tk-card is-receipt">
                      <div className="re-tk-lbl">{agentReceipt.summary}</div>
                      <div className="re-tk-trace-list">
                        {agentReceipt.receipts.map((r) => (
                          <div key={r.actionId} className="re-tk-trace-item items-center">
                            <span
                              className={`re-tk-trace-dot ${
                                r.status === "SUCCESS" ? "is-ok" : r.status === "FAILED" ? "is-fail" : ""
                              }`}
                              style={{ marginTop: 0 }}
                            />
                            <span
                              className={`re-tk-badge ${
                                r.status === "SUCCESS" ? "ok" : r.status === "FAILED" ? "bad" : "warn"
                              }`}
                            >
                              {r.status === "SUCCESS" ? "成功" : r.status === "FAILED" ? "失败" : "跳过"}
                            </span>
                            <span className="re-tk-mini flex-1">{r.message}</span>
                            {r.jumpPath && (
                              <Button variant="link" size="xs" onClick={() => jumpFromReceipt(r.jumpPath)}>
                                查看记录
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {agentPlan.draftWechatReply && (
                    <div className="re-tk-card">
                      <div className="re-tk-head">
                        <span className="re-tk-lbl" style={{ marginBottom: 0 }}>
                          已拟好客户确认微信消息
                        </span>
                        <Button
                          size="xs"
                          variant="soft"
                          onClick={() => void copyTextWithToast(agentPlan.draftWechatReply, "确认微信消息")}
                        >
                          一键复制
                        </Button>
                      </div>
                      <div className="re-tk-quote">{agentPlan.draftWechatReply}</div>
                    </div>
                  )}

                  {agentPlan.ragCitations?.length > 0 && (
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">本次引用企业房产知识库依据</div>
                      <div className="re-tk-rag-list">
                        {agentPlan.ragCitations.map((c) => (
                          <div key={c.citationNo} className="re-tk-rag-item">
                            <div className="re-tk-rag-head">
                              <span className="re-tk-rag-no">[{c.citationNo}]</span>
                              <strong>《{c.docName}》</strong>
                              <span className="re-tk-sub">P{c.pageNo} · {c.sectionTitle}</span>
                            </div>
                            <div className="re-tk-rag-excerpt">{c.excerpt}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {agentHistory.length > 0 && (
                <div className="re-tk-card">
                  <div className="re-tk-lbl">近期 AI 代办记录</div>
                  {agentHistory.slice(0, 5).map((h) => (
                    <div key={h.planId} className="re-tk-unit-row">
                      <span className="re-tk-mini flex-1 truncate">{h.instruction}</span>
                      <span
                        className={`re-tk-badge ${
                          h.status === "EXECUTED" ? "ok" : h.status === "FAILED" ? "bad" : "warn"
                        }`}
                      >
                        {h.status === "EXECUTED" ? "已执行" : h.status === "PARTIAL" ? "部分完成" : "已生成草案"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== 1. 30 秒极速战前简报 ==================== */}
          {activeTab === "battle" && (
            <div className="re-tk-pane">
              {battleLoading && !battleData && (
                <div className="re-tk-card is-stream flex items-center justify-between">
                  <span className="text-xs font-medium text-blue-700">正在生成30秒战前简报…</span>
                  <ReMicroMotionBadge variant="ai-wave" label="分析中" />
                </div>
              )}
              {battleData && (
                <>
                  <div className="re-tk-summary">
                    <div>
                      <div className="re-tk-title">{battleData.oneLineStatus}</div>
                      <div className="re-tk-sub">
                        {battleData.customerName} {battleData.phoneMasked ? `(${battleData.phoneMasked})` : ""} · 引擎：
                        {battleData.aiSource.startsWith("LLM:") ? battleData.aiSource.slice(4) : "规则引擎"}
                      </div>
                    </div>
                    <div className="re-tk-right">
                      <div
                        className={`re-tk-win re-tabular ${
                          battleData.winProbabilityPct >= 75
                            ? "ok"
                            : battleData.winProbabilityPct >= 50
                              ? "warn"
                              : "bad"
                        }`}
                      >
                        {battleData.winProbabilityPct}%
                      </div>
                      <Button size="xs" variant="outline" loading={battleLoading} onClick={() => void loadBattleCard(true)}>
                        刷新
                      </Button>
                    </div>
                  </div>

                  <div className="re-tk-card">
                    <div className="re-tk-lbl">上回卡在哪里</div>
                    <div className="re-tk-txt">{battleData.lastStuckPoint}</div>
                  </div>

                  <div className="re-tk-card">
                    <div className="re-tk-head">
                      <span className="re-tk-lbl" style={{ marginBottom: 0 }}>
                        开口第一句话（接通/见面照念）
                      </span>
                      <Button
                        size="xs"
                        variant="soft"
                        onClick={() => void copyTextWithToast(battleData.openingHook, "开口破冰话术")}
                      >
                        复制
                      </Button>
                    </div>
                    <div className="re-tk-quote">{battleData.openingHook}</div>
                  </div>

                  {battleData.decisionMakers?.length > 0 && (
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">家庭决策人速览</div>
                      <div className="re-tk-dm-grid">
                        {battleData.decisionMakers.map((m, i) => (
                          <div key={i} className="re-tk-dm-item">
                            <div className="re-tk-head">
                              <strong>{m.roleName}</strong>
                              <span
                                className={`re-tk-badge ${
                                  m.stance.includes("支持") ? "ok" : m.stance.includes("卡点") ? "bad" : "warn"
                                }`}
                              >
                                {m.stance}
                              </span>
                            </div>
                            <div className="re-tk-mini">
                              <span className="re-tk-k">在意</span>
                              {m.keyFocus}
                            </div>
                            <div className="re-tk-mini">
                              <span className="re-tk-k">最怕</span>
                              {m.fearPoint}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="re-tk-two-col">
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">今天必问 3 个推进问题</div>
                      <ol className="re-tk-list list-decimal">
                        {battleData.threeMustAskQuestions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ol>
                    </div>
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">禁区红线（千万别提）</div>
                      <ul className="re-tk-list is-bad list-disc">
                        {battleData.redLinesDoNotMention.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {battleData.recommendedUnits?.length > 0 && (
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">今日主推匹配房源</div>
                      {battleData.recommendedUnits.map((u) => (
                        <div key={u.unitId} className="re-tk-unit-row">
                          <strong>
                            {u.projectName} {u.unitLabel}
                          </strong>
                          <span className="re-tk-sub">
                            {u.layoutText} · {u.areaSqm || "-"}㎡ · 总价 {fmtWan(u.totalPrice)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ==================== 2. 事中·微信/谈单秒回外挂（SSE 流式 + RAG 引用） ==================== */}
          {activeTab === "reply" && (
            <div className="re-tk-pane">
              <div className="re-tk-card">
                <div className="re-tk-head" style={{ marginBottom: 10 }}>
                  <div className="inline-flex gap-1.5">
                    <Button
                      size="xs"
                      variant={replyMode === "text" ? "primary" : "outline"}
                      onClick={() => setReplyMode("text")}
                    >
                      粘贴客户原话（流式）
                    </Button>
                    <Button
                      size="xs"
                      variant={replyMode === "screenshot" ? "primary" : "outline"}
                      onClick={() => setReplyMode("screenshot")}
                    >
                      上传微信截图识图
                    </Button>
                  </div>
                  <div style={{ width: 120 }}>
                    <Select
                      size="sm"
                      value={replyScene}
                      onValueChange={setReplyScene}
                      options={[
                        { value: "WECHAT", label: "微信聊天" },
                        { value: "CALL", label: "电话中" },
                        { value: "ONSITE", label: "现场带看" },
                        { value: "NEGOTIATION", label: "坐下谈单" }
                      ]}
                    />
                  </div>
                </div>

                {replyMode === "text" ? (
                  <>
                    <Textarea
                      rows={3}
                      value={replyInput}
                      placeholder="把客户刚发来的微信砍价、比竞品、问首付契税、嫌噪音或推脱原话贴在这里…"
                      onChange={(e) => setReplyInput(e.target.value)}
                    />
                    <div className="re-tk-sample-pills">
                      {REPLY_QUICK_SAMPLES.map((s, idx) => (
                        <Button key={idx} size="xs" variant="outline" onClick={() => setReplyInput(s)}>
                          示例{idx + 1}
                        </Button>
                      ))}
                      {replyStreaming && (
                        <Button
                          size="xs"
                          variant="dangerOutline"
                          className="ml-auto"
                          onClick={stopReplyStream}
                        >
                          停止生成
                        </Button>
                      )}
                      <Button
                        variant="primary"
                        size="xs"
                        className={replyStreaming ? "" : "ml-auto"}
                        loading={replyLoading}
                        onClick={() => void runReplyCopilot()}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        流式生成 3 版回复
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="re-tk-upload-bar">
                      <label className="re-tk-upload-trigger">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{replyImagePreview ? "重新选择微信截图" : "上传客户微信聊天截图"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/*"
                          className="hidden"
                          onChange={onPickReplyImage}
                        />
                      </label>
                      <Button
                        variant="primary"
                        size="xs"
                        loading={replyLoading}
                        onClick={() => void runReplyCopilot()}
                      >
                        识图生成回复
                      </Button>
                    </div>
                    {replyImagePreview && (
                      <img src={replyImagePreview} alt="截图预览" className="re-tk-img-preview" />
                    )}
                  </>
                )}
              </div>

              {(replyStreaming || (replyStreamText && !replyData)) && (
                <div className="re-tk-card is-stream">
                  <div className="re-tk-head">
                    <span className="re-tk-lbl" style={{ marginBottom: 0 }}>
                      {replyStreamStage || "AI 正在实时流式输出…"}
                    </span>
                    <ReMicroMotionBadge variant="ai-wave" label="实时流式" />
                  </div>
                  <pre className="re-tk-stream-pre">
                    {replyStreamText}
                    {replyStreaming && <span className="re-tk-stream-cursor">|</span>}
                  </pre>
                </div>
              )}

              {activeCitations.length > 0 && (
                <div className="re-tk-card">
                  <div className="re-tk-lbl inline-flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-blue-600" />
                    企业房产知识库 RAG 权威依据（杜绝政策幻觉）
                  </div>
                  <div className="re-tk-rag-list">
                    {activeCitations.map((c) => (
                      <div key={c.citationNo} className="re-tk-rag-item">
                        <div className="re-tk-rag-head">
                          <span className="re-tk-rag-no">[{c.citationNo}]</span>
                          <strong>《{c.docName}》</strong>
                          <span className="re-tk-sub">P{c.pageNo} · {c.sectionTitle}</span>
                        </div>
                        <div className="re-tk-rag-excerpt">{c.excerpt}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {replyData && (
                <>
                  <div className="re-tk-card">
                    <div className="re-tk-head">
                      <span className="re-tk-lbl" style={{ marginBottom: 0 }}>
                        潜台词拆穿 & 雷区提醒
                      </span>
                      <span className="re-tk-sub">{replyData.aiSource}</span>
                    </div>
                    <div className="re-tk-mini">
                      <span className="re-tk-k">潜台词</span>
                      {replyData.customerSubtext}
                    </div>
                    <div className="re-tk-mini mt-1.5 text-red-700">
                      <span className="re-tk-k is-bad">千万别回</span>
                      {replyData.doNotSay}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {replyData.replies.map((opt) => (
                      <div key={opt.styleKey} className="re-tk-card">
                        <div className="re-tk-head">
                          <div>
                            <strong className="text-[13.5px]">{opt.styleLabel}</strong>
                            <span className="re-tk-sub ml-2">{opt.strategyTip}</span>
                          </div>
                          <Button
                            size="xs"
                            variant="soft"
                            onClick={() => void copyTextWithToast(opt.script, opt.styleLabel)}
                          >
                            <Copy className="h-3 w-3" />
                            一键复制
                          </Button>
                        </div>
                        <div className="re-tk-quote">{opt.script}</div>
                      </div>
                    ))}
                  </div>

                  {replyData.competitorCounterCard?.length > 0 && (
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">竞品反杀硬核抓手</div>
                      <ul className="re-tk-list list-disc">
                        {replyData.competitorCounterCard.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ==================== 3. 事后·零打字一键回写 CRM ==================== */}
          {activeTab === "crm" && (
            <div className="re-tk-pane">
              <div className="re-tk-summary">
                <div className="re-tk-title">CRM 档案自动回写</div>
                <Button size="xs" variant="outline" loading={crmLoading} onClick={() => void loadCrmSyncPreview()}>
                  重新提取
                </Button>
              </div>

              {crmLoading && !crmPreview && (
                <div className="re-tk-card is-stream flex items-center justify-between">
                  <span className="text-xs text-blue-700">正在从录音与微信提炼CRM变更…</span>
                  <ReMicroMotionBadge variant="ai-wave" label="提取中" />
                </div>
              )}

              {crmPreview && (
                <div className="re-tk-card space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">预算下限(元)</label>
                      <Input
                        type="number"
                        step={100000}
                        value={crmForm.budgetMin ?? ""}
                        onChange={(e) =>
                          setCrmForm((f) => ({
                            ...f,
                            budgetMin: e.target.value ? Number(e.target.value) : undefined
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">预算上限(元)</label>
                      <Input
                        type="number"
                        step={100000}
                        value={crmForm.budgetMax ?? ""}
                        onChange={(e) =>
                          setCrmForm((f) => ({
                            ...f,
                            budgetMax: e.target.value ? Number(e.target.value) : undefined
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">首付上限(元)</label>
                      <Input
                        type="number"
                        step={100000}
                        value={crmForm.downPaymentMax ?? ""}
                        onChange={(e) =>
                          setCrmForm((f) => ({
                            ...f,
                            downPaymentMax: e.target.value ? Number(e.target.value) : undefined
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">月供上限(元)</label>
                      <Input
                        type="number"
                        step={1000}
                        value={crmForm.monthlyPayMax ?? ""}
                        onChange={(e) =>
                          setCrmForm((f) => ({
                            ...f,
                            monthlyPayMax: e.target.value ? Number(e.target.value) : undefined
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">意向星级</label>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="inline-flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            className="cursor-pointer p-0.5"
                            onClick={() => setCrmForm((f) => ({ ...f, intentLevel: star }))}
                          >
                            <Star
                              className={`h-4 w-4 ${
                                star <= crmForm.intentLevel
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-slate-300"
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                      <span className="re-tk-sub">{crmForm.intentBasis}</span>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">核心卡点</label>
                    <Input
                      value={crmForm.blockersText}
                      onChange={(e) => setCrmForm((f) => ({ ...f, blockersText: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-secondary">下一步动作</label>
                    <Input
                      value={crmForm.nextAction}
                      onChange={(e) => setCrmForm((f) => ({ ...f, nextAction: e.target.value }))}
                    />
                  </div>

                  {crmForm.preferences.length > 0 && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-fg-secondary">新增客户偏好</label>
                      <div className="flex flex-col gap-1.5">
                        {crmForm.preferences.map((p, idx) => (
                          <div key={idx} className="flex items-center gap-2 text-xs">
                            <StatusBadge tone="neutral">{p.proposerLabel}</StatusBadge>
                            <span className="flex-1 text-fg">{p.content}</span>
                            <Button
                              variant="link"
                              size="xs"
                              className="text-danger"
                              onClick={() =>
                                setCrmForm((f) => ({
                                  ...f,
                                  preferences: f.preferences.filter((_, i) => i !== idx)
                                }))
                              }
                            >
                              删
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Switch
                      checked={crmForm.createWorkPlan}
                      onCheckedChange={(v) => setCrmForm((f) => ({ ...f, createWorkPlan: v }))}
                      label="同步写入我的今日/日程工作计划（带提前30分钟提醒）"
                    />
                    {crmForm.createWorkPlan && (
                      <Input
                        value={crmForm.workPlanTitle}
                        placeholder="待办标题"
                        onChange={(e) => setCrmForm((f) => ({ ...f, workPlanTitle: e.target.value }))}
                      />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Switch
                      checked={crmForm.writeFollowUp}
                      onCheckedChange={(v) => setCrmForm((f) => ({ ...f, writeFollowUp: v }))}
                      label="同步归档规范跟进记录并顺延保护期"
                    />
                    {crmForm.writeFollowUp && (
                      <Textarea
                        rows={3}
                        value={crmForm.followUpSummary}
                        onChange={(e) => setCrmForm((f) => ({ ...f, followUpSummary: e.target.value }))}
                      />
                    )}
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button variant="primary" size="sm" loading={crmApplying} onClick={() => void submitCrmSync()}>
                      一键回写 CRM 档案与待办
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== 4. 客户专属《置业算价对比方案卡》 ==================== */}
          {activeTab === "proposal" && (
            <div className="re-tk-pane">
              <div className="re-tk-prop-bar">
                <span className="re-tk-mini">首付</span>
                <div style={{ width: 86 }}>
                  <Select
                    size="sm"
                    value={String(propForm.downPaymentPct)}
                    onValueChange={(v) => setPropForm((f) => ({ ...f, downPaymentPct: Number(v) }))}
                    options={[
                      { value: "15", label: "15%" },
                      { value: "20", label: "20%" },
                      { value: "30", label: "30%" },
                      { value: "40", label: "40%" }
                    ]}
                  />
                </div>
                <span className="re-tk-mini">年限</span>
                <div style={{ width: 86 }}>
                  <Select
                    size="sm"
                    value={String(propForm.loanYears)}
                    onValueChange={(v) => setPropForm((f) => ({ ...f, loanYears: Number(v) }))}
                    options={[
                      { value: "20", label: "20年" },
                      { value: "25", label: "25年" },
                      { value: "30", label: "30年" }
                    ]}
                  />
                </div>
                <span className="re-tk-mini">利率%</span>
                <Input
                  type="number"
                  min={1.5}
                  max={6.5}
                  step={0.05}
                  className="h-8 w-24 text-xs"
                  value={propForm.annualRatePct}
                  onChange={(e) =>
                    setPropForm((f) => ({ ...f, annualRatePct: Number(e.target.value) || 3.15 }))
                  }
                />
                <Button variant="primary" size="xs" loading={propLoading} onClick={() => void loadProposalCard()}>
                  重新测算
                </Button>
                {propData && (
                  <>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => void copyTextWithToast(propData.wechatShareText, "专属置业算价方案")}
                    >
                      复制发微信
                    </Button>
                    <Button variant="soft" size="xs" onClick={() => void openProposalPoster()}>
                      <ImageIcon className="h-3.5 w-3.5" />
                      生成微信算价海报 / GIF
                    </Button>
                  </>
                )}
              </div>

              {propLoading && !propData && (
                <div className="re-tk-card is-stream flex items-center justify-between">
                  <span className="text-xs text-blue-700">正在拉取在售销控并测算专属置业方案…</span>
                  <ReMicroMotionBadge variant="ai-wave" label="测算中" />
                </div>
              )}

              {propData && (
                <>
                  <div className="re-tk-proposal-sheet">
                    <div className="re-tk-ps-head">
                      <div className="re-tk-ps-title">{propData.headline}</div>
                      <div className="re-tk-ps-meta">
                        专属置业顾问：{propData.advisorName} · 按揭口径：首付 {propData.downPaymentPct}% /{" "}
                        {propData.loanYears} 年 / 利率 {propData.annualRatePct}%
                      </div>
                    </div>
                    <p className="re-tk-txt my-2.5">{propData.tailoredPitch}</p>

                    {propData.units?.length > 0 && (
                      <div className="re-data-table-wrap">
                        <table className="re-data-table">
                          <thead>
                            <tr>
                              <th>项目</th>
                              <th>房号</th>
                              <th>户型/面积</th>
                              <th>总价</th>
                              <th>参考首付</th>
                              <th>参考月供</th>
                            </tr>
                          </thead>
                          <tbody>
                            {propData.units.map((u) => (
                              <tr key={u.unitId}>
                                <td>{u.projectName}</td>
                                <td>{u.unitLabel}</td>
                                <td>
                                  {u.layoutText} · {u.areaSqm || "-"}㎡
                                </td>
                                <td>
                                  <strong className="re-tabular">{fmtWan(u.totalPrice)}</strong>
                                </td>
                                <td className="re-tabular">{fmtWan(u.downPaymentAmount)}</td>
                                <td>
                                  <strong className="re-tabular">
                                    ¥{Number(u.monthlyPayment || 0).toLocaleString()}
                                  </strong>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {propData.competitorEdge?.length > 0 && (
                      <ul className="re-tk-list list-disc mt-2.5">
                        {propData.competitorEdge.map((e, i) => (
                          <li key={i}>{e}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="re-tk-card">
                    <div className="re-tk-head">
                      <span className="re-tk-lbl" style={{ marginBottom: 0 }}>
                        微信转发排版全文
                      </span>
                      <Button
                        size="xs"
                        variant="soft"
                        onClick={() => void copyTextWithToast(propData.wechatShareText, "专属置业方案")}
                      >
                        一键复制
                      </Button>
                    </div>
                    <pre className="re-tk-share-pre">{propData.wechatShareText}</pre>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== 5. 基于真实录音的 AI 刁钻客户对练 ==================== */}
          {activeTab === "roleplay" && (
            <div className="re-tk-pane">
              {rpLoading && !rpData && (
                <div className="re-tk-card is-stream flex items-center justify-between">
                  <span className="text-xs text-blue-700">AI 教练正在生成点评与评分…</span>
                  <ReMicroMotionBadge variant="ai-wave" label="对练准备" />
                </div>
              )}

              {rpData && (
                <>
                  <div className="re-tk-summary">
                    <div>
                      <div className="re-tk-title">{rpData.personaTitle}</div>
                      <div className="re-tk-sub">{rpData.scenarioBrief}</div>
                    </div>
                    <div className="re-tk-right">
                      {rpData.roundNo > 0 && (
                        <StatusBadge tone={rpData.passed ? "success" : "warning"}>
                          {rpData.passed
                            ? `已通关 · ${rpData.coachScore}分`
                            : `第${rpData.roundNo}轮 · ${rpData.coachScore}分`}
                        </StatusBadge>
                      )}
                      <Button size="xs" variant="outline" onClick={() => void startRealRoleplay()}>
                        重新开局
                      </Button>
                    </div>
                  </div>

                  {rpData.originalWeakQuote && (
                    <div className="re-tk-card">
                      <div className="re-tk-mini">
                        <span className="re-tk-k is-bad">上次丢分点</span>
                        {rpData.originalWeakQuote}
                      </div>
                    </div>
                  )}

                  <div className="re-tk-rp-stream">
                    {rpData.history.map((turn, idx) => (
                      <div
                        key={idx}
                        className={`re-tk-rp-row ${turn.role === "advisor" ? "is-adv" : "is-buyer"}`}
                      >
                        <div className="re-tk-rp-who">
                          {turn.role === "buyer" ? "真实客户（AI 扮演）" : "我（置业顾问）"}
                          {turn.score != null && (
                            <span
                              className={`re-tk-badge ml-1.5 ${turn.score >= 80 ? "ok" : "warn"}`}
                            >
                              {turn.score}分 · {turn.coachTip}
                            </span>
                          )}
                        </div>
                        <div className="re-tk-rp-bubble">{turn.content}</div>
                      </div>
                    ))}
                  </div>

                  <div className="re-tk-card">
                    <div className="re-tk-lbl">AI 教练实时点评与参考话术</div>
                    {rpData.coachGoodPoints.map((g, i) => (
                      <div key={`g-${i}`} className="re-tk-mini">
                        <span className="re-tk-k">亮点</span>
                        {g}
                      </div>
                    ))}
                    {rpData.coachGaps.map((gap, i) => (
                      <div key={`b-${i}`} className="re-tk-mini mt-1">
                        <span className="re-tk-k is-bad">缺口</span>
                        {gap}
                      </div>
                    ))}
                    {rpData.championCounterScript && (
                      <div className="re-tk-quote mt-2">
                        <div className="re-tk-head" style={{ marginBottom: 4 }}>
                          <strong className="text-xs text-blue-700">参考应对话术</strong>
                          <Button
                            size="xs"
                            variant="link"
                            onClick={() =>
                              void copyTextWithToast(rpData.championCounterScript, "参考应对话术")
                            }
                          >
                            复制
                          </Button>
                        </div>
                        {rpData.championCounterScript}
                      </div>
                    )}
                  </div>

                  {rpData.ragCitations && rpData.ragCitations.length > 0 && (
                    <div className="re-tk-card">
                      <div className="re-tk-lbl">本轮引用的企业知识库话术依据</div>
                      <div className="re-tk-rag-list">
                        {rpData.ragCitations.map((c) => (
                          <div key={c.citationNo} className="re-tk-rag-item">
                            <div className="re-tk-rag-head">
                              <span className="re-tk-rag-no">[{c.citationNo}]</span>
                              <strong>《{c.docName}》</strong>
                              <span className="re-tk-sub">P{c.pageNo} · {c.sectionTitle}</span>
                            </div>
                            <div className="re-tk-rag-excerpt">{c.excerpt}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="re-tk-rp-composer">
                    <Textarea
                      rows={2}
                      value={rpInput}
                      placeholder="输入你的现场回击话术（≥80分即通关，Ctrl+Enter 发送）…"
                      onChange={(e) => setRpInput(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                          void sendRoleplayTurn();
                        }
                      }}
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      loading={rpLoading}
                      className="shrink-0"
                      onClick={() => void sendRoleplayTurn()}
                    >
                      发送回击并评分
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      <ReSalesPosterDialog
        open={posterVisible}
        onOpenChange={setPosterVisible}
        payload={posterPayload}
      />
    </>
  );
}

export default ReAdvisorAiToolkitDrawer;
