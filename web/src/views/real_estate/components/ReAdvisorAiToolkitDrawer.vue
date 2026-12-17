<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Mic,
  MicOff,
  RefreshCw,
  Sparkles,
  Upload
} from "@lucide/vue";
import ReMicroMotionBadge from "@/components/real_estate/ReMicroMotionBadge.vue";
import {
  applyAdvisorCrmSync,
  executeAdvisorAgent,
  generateAdvisorProposalCard,
  getAdvisorBattleCard,
  getReKnowledgeStatus,
  listAdvisorAgentHistory,
  planAdvisorAgent,
  previewAdvisorCrmSync,
  runAdvisorCallRoleplay,
  runAdvisorReplyCopilotScreenshot,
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
} from "@/api/modules/real-estate-advisor-ai";
import ReSalesPosterDialog, { type PosterPayload } from "./ReSalesPosterDialog.vue";
import { getLatestOpportunityShare } from "@/api/modules/real-estate-commercial";
import { useAuthStore } from "@/stores/modules/auth";

export type AdvisorAiTab = "agent" | "battle" | "reply" | "crm" | "proposal" | "roleplay";

const props = defineProps<{
  modelValue: boolean;
  initialTab?: AdvisorAiTab;
  opportunityId?: number;
  callId?: number;
  customerName?: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [val: boolean];
  synced: [];
}>();

const router = useRouter();
const authStore = useAuthStore();
const activeTab = ref<AdvisorAiTab>(props.initialTab || "agent");
const posterVisible = ref(false);
const posterPayload = ref<PosterPayload | null>(null);

// ==================== 0. 企业房产知识库 RAG 状态 ====================
const kbStatus = ref<KnowledgeStatusResponse | null>(null);
const kbSyncing = ref(false);
async function loadKbStatus() {
  try {
    kbStatus.value = await getReKnowledgeStatus();
  } catch {
    // ignore
  }
}
async function handleSyncKb() {
  kbSyncing.value = true;
  try {
    kbStatus.value = await syncReKnowledgeBase();
    ElMessage.success(kbStatus.value.message || "房产政策与话术知识库已同步");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "同步知识库失败");
  } finally {
    kbSyncing.value = false;
  }
}

// ==================== 0B. 一句话 Tool-Calling 自主执行 Agent ====================
const agentInput = ref("");
const agentPlanning = ref(false);
const agentExecuting = ref(false);
const agentPlan = ref<AgentPlanResponse | null>(null);
const agentReceipt = ref<AgentExecuteResponse | null>(null);
const agentHistory = ref<AgentHistoryItem[]>([]);
const voiceListening = ref(false);
let speechRec: any = null;

const agentExamples = [
  "张先生刚微信说预算提到220万，想这周六下午3点看118平三房，帮我更新需求、匹配房源、安排带看并拟好确认微信",
  "新建客户王女士 13812345678，预算180-230万刚需三房，明天上午10点回访并查一下首付契税政策",
  "刚通完电话客户接受总价但担心临路噪音和首付压力，帮我记跟进、查政策与隔音话术并约周日上午10点复看"
];

function toggleVoiceDictation() {
  const SpeechCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechCtor) {
    ElMessage.info("当前浏览器不支持网页语音识别，可直接粘贴语音转文字或打字输入");
    return;
  }
  if (voiceListening.value && speechRec) {
    speechRec.stop();
    voiceListening.value = false;
    return;
  }
  speechRec = new SpeechCtor();
  speechRec.lang = "zh-CN";
  speechRec.continuous = false;
  speechRec.interimResults = false;
  speechRec.onresult = (event: any) => {
    const transcript = event?.results?.[0]?.[0]?.transcript || "";
    if (transcript) {
      agentInput.value = agentInput.value ? `${agentInput.value} ${transcript}` : transcript;
    }
  };
  speechRec.onerror = () => {
    voiceListening.value = false;
    ElMessage.warning("语音识别未捕获到清晰音频，请重试或直接输入文字");
  };
  speechRec.onend = () => {
    voiceListening.value = false;
  };
  voiceListening.value = true;
  speechRec.start();
}

async function loadAgentHistory() {
  try {
    agentHistory.value = await listAdvisorAgentHistory();
  } catch {
    // ignore
  }
}

async function runAgentPlan() {
  if (!agentInput.value.trim()) {
    ElMessage.warning("请输入一句话业务指令");
    return;
  }
  agentPlanning.value = true;
  agentReceipt.value = null;
  try {
    agentPlan.value = await planAdvisorAgent({
      instruction: agentInput.value.trim(),
      opportunityId: props.opportunityId
    });
    void loadAgentHistory();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "解析 AI 代办指令失败");
  } finally {
    agentPlanning.value = false;
  }
}

async function runAgentExecute() {
  if (!agentPlan.value) return;
  const checked = agentPlan.value.actions.filter((a) => a.selected);
  if (!checked.length) {
    ElMessage.warning("请至少勾选一项要执行的动作");
    return;
  }
  agentExecuting.value = true;
  try {
    agentReceipt.value = await executeAdvisorAgent({
      planId: agentPlan.value.planId,
      opportunityId: agentPlan.value.resolvedOpportunityId ?? props.opportunityId,
      actions: agentPlan.value.actions.map((a) => ({
        actionId: a.actionId,
        toolType: a.toolType,
        selected: a.selected,
        params: a.params
      }))
    });
    ElMessage.success(agentReceipt.value.summary);
    emit("synced");
    void loadAgentHistory();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "执行 AI 代办失败");
  } finally {
    agentExecuting.value = false;
  }
}

function jumpFromReceipt(path?: string) {
  if (!path) return;
  emit("update:modelValue", false);
  void router.push(path);
}

async function openProposalPoster() {
  if (!propData.value) return;
  const topUnit = propData.value.units?.[0];
  let publicUrl = "";
  if (props.opportunityId) {
    try {
      const latest = await getLatestOpportunityShare(props.opportunityId);
      if (latest?.shareToken) {
        publicUrl = `${window.location.origin}/public/re-share/${latest.shareToken}`;
      }
    } catch {
      // ignore
    }
  }
  if (!publicUrl) {
    publicUrl = `${window.location.origin}/public/re-floor-plan/2${authStore.currentUser?.userId ? `?advisor=${authStore.currentUser.userId}` : ""}`;
  }
  posterPayload.value = {
    kind: "PROPOSAL",
    projectName: topUnit?.projectName || "专属置业精选方案",
    headline: propData.value.headline || "一对一专属算价对比方案",
    priceLabel: topUnit ? `参考总价 ${fmtWan(topUnit.totalPrice)} · 首付 ${fmtWan(topUnit.downPaymentAmount)}` : undefined,
    metrics: topUnit
      ? [
          { label: "首推房号", value: topUnit.unitLabel },
          { label: "户型面积", value: `${topUnit.layoutText || "-"} ${topUnit.areaSqm || ""}㎡` },
          { label: "参考首付", value: fmtWan(topUnit.downPaymentAmount) },
          { label: "参考月供", value: `¥${Number(topUnit.monthlyPayment || 0).toLocaleString()}` }
        ]
      : [
          { label: "首付比例", value: `${propData.value.downPaymentPct}%` },
          { label: "贷款年限", value: `${propData.value.loanYears}年` },
          { label: "按揭利率", value: `${propData.value.annualRatePct}%` }
        ],
    highlights: (propData.value.competitorEdge || []).slice(0, 4),
    pitchSummary: propData.value.tailoredPitch || propData.value.wechatShareText,
    advisorName: propData.value.advisorName,
    shareUrl: publicUrl
  };
  posterVisible.value = true;
}

const drawerTitle = computed(() => {
  const who = props.customerName ? ` · ${props.customerName}` : "";
  return `顾问 AI 实战副驾驶${who}`;
});

async function copyText(text: string, label = "内容") {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`${label}已复制，可直接发送微信`);
  } catch {
    ElMessage.info(text);
  }
}

function fmtWan(n?: number | null): string {
  if (n == null || n <= 0) return "-";
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return `${Math.round(n)}元`;
}

// ==================== 1. 30 秒战前简报 ====================
const battleLoading = ref(false);
const battleData = ref<BattleCardResponse | null>(null);
async function loadBattleCard(refresh = false) {
  if (!props.opportunityId) return;
  battleLoading.value = true;
  try {
    battleData.value = await getAdvisorBattleCard(props.opportunityId, refresh);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载30秒战前简报失败");
  } finally {
    battleLoading.value = false;
  }
}

// ==================== 2. 事中·微信/谈单秒回外挂（SSE 实时流式 + 企业知识库 RAG） ====================
const replyLoading = ref(false);
const replyStreaming = ref(false);
const replyStreamStage = ref("");
const replyStreamText = ref("");
const replyStreamCitations = ref<RagCitationItem[]>([]);
let replyAbort: AbortController | null = null;

const replyMode = ref<"text" | "screenshot">("text");
const replyScene = ref("WECHAT");
const replyInput = ref("");
const replyImageFile = ref<File | null>(null);
const replyImagePreview = ref("");
const replyData = ref<ReplyCopilotResponse | null>(null);

const replyQuickSamples = [
  "隔壁盘同面积便宜30万，你们凭啥这么贵？",
  "现在首套首付最低多少？118平契税交几个点？",
  "5号楼靠主路晚上会不会太吵？我回家跟老婆商量下。"
];

function stopReplyStream() {
  if (replyAbort) {
    replyAbort.abort();
    replyAbort = null;
  }
  replyStreaming.value = false;
  replyLoading.value = false;
}

onBeforeUnmount(() => {
  stopReplyStream();
  if (speechRec) {
    try { speechRec.stop(); } catch { /* ignore */ }
  }
});

function onPickReplyImage(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0] || null;
  replyImageFile.value = f;
  if (replyImagePreview.value) {
    URL.revokeObjectURL(replyImagePreview.value);
    replyImagePreview.value = "";
  }
  if (f) replyImagePreview.value = URL.createObjectURL(f);
}

async function runReplyCopilot() {
  stopReplyStream();
  if (replyMode.value === "screenshot") {
    if (!replyImageFile.value) {
      ElMessage.warning("请先上传客户发来的微信截图");
      return;
    }
    replyLoading.value = true;
    try {
      const fd = new FormData();
      fd.append("file", replyImageFile.value);
      if (props.opportunityId) fd.append("opportunityId", String(props.opportunityId));
      fd.append("scene", replyScene.value);
      replyData.value = await runAdvisorReplyCopilotScreenshot(fd);
      replyStreamCitations.value = replyData.value?.ragCitations || [];
    } catch (e: any) {
      ElMessage.error(e?.response?.data?.message || e?.message || "生成秒回建议失败");
    } finally {
      replyLoading.value = false;
    }
    return;
  }

  if (!replyInput.value.trim()) {
    ElMessage.warning("请粘贴或输入客户刚刚发来的原话");
    return;
  }

  replyStreaming.value = true;
  replyLoading.value = true;
  replyStreamStage.value = "正在连接 AI 流式引擎并检索企业房产知识库…";
  replyStreamText.value = "";
  replyStreamCitations.value = [];
  replyData.value = null;
  replyAbort = new AbortController();

  try {
    await streamAdvisorReplyCopilot(
      {
        opportunityId: props.opportunityId,
        customerMessage: replyInput.value.trim(),
        scene: replyScene.value
      },
      {
        onStatus: (p) => {
          if (p?.message) replyStreamStage.value = p.message;
        },
        onCitations: (p) => {
          replyStreamCitations.value = (p?.citations || []) as RagCitationItem[];
        },
        onDelta: (chunk) => {
          replyStreamText.value += chunk;
        },
        onResult: (res) => {
          replyData.value = res;
          if (res?.ragCitations?.length) {
            replyStreamCitations.value = res.ragCitations;
          }
        },
        onError: (msg) => {
          ElMessage.error(msg || "流式生成中断");
        },
        onDone: () => {
          replyStreamStage.value = "";
        }
      },
      replyAbort.signal
    );
  } catch (e: any) {
    if (e?.name !== "AbortError") {
      ElMessage.error(e?.message || "流式生成回复失败");
    }
  } finally {
    replyStreaming.value = false;
    replyLoading.value = false;
    replyAbort = null;
  }
}

// ==================== 3. 事后·零打字一键回写 CRM ====================
const crmLoading = ref(false);
const crmApplying = ref(false);
const crmPreview = ref<CrmSyncPreviewResponse | null>(null);
const crmForm = reactive({
  budgetMin: undefined as number | undefined,
  budgetMax: undefined as number | undefined,
  downPaymentMax: undefined as number | undefined,
  monthlyPayMax: undefined as number | undefined,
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
  preferences: [] as CrmSyncPreferenceCandidate[]
});

async function loadCrmSyncPreview() {
  if (!props.opportunityId) return;
  crmLoading.value = true;
  try {
    const res = await previewAdvisorCrmSync(props.opportunityId);
    crmPreview.value = res;
    crmForm.budgetMin = res.suggestedBudgetMin ?? res.currentBudgetMin;
    crmForm.budgetMax = res.suggestedBudgetMax ?? res.currentBudgetMax;
    crmForm.downPaymentMax = res.suggestedDownPaymentMax;
    crmForm.monthlyPayMax = res.suggestedMonthlyPayMax;
    crmForm.paymentMethod = res.suggestedPaymentMethod || "MORTGAGE";
    crmForm.intentLevel = res.suggestedIntentLevel || 3;
    crmForm.intentBasis = res.suggestedIntentBasis || "";
    crmForm.blockersText = res.suggestedBlockersText || "";
    crmForm.nextAction = res.suggestedNextAction || "";
    crmForm.nextActionDueAt = res.suggestedNextActionDueAt || "";
    crmForm.workPlanTitle = res.suggestedWorkPlan?.title || "";
    crmForm.workPlanDate = res.suggestedWorkPlan?.planDate || "";
    crmForm.workPlanTime = res.suggestedWorkPlan?.scheduledStartAt || "";
    crmForm.workPlanPriority = res.suggestedWorkPlan?.priority || "HIGH";
    crmForm.followUpSummary = res.suggestedFollowUpSummary || "";
    crmForm.preferences = (res.newPreferences || []).map((p) => ({ ...p }));
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "提取 CRM 自动回写建议失败");
  } finally {
    crmLoading.value = false;
  }
}

async function submitCrmSync() {
  if (!props.opportunityId) return;
  crmApplying.value = true;
  try {
    const res = await applyAdvisorCrmSync(props.opportunityId, {
      budgetMin: crmForm.budgetMin ?? null,
      budgetMax: crmForm.budgetMax ?? null,
      downPaymentMax: crmForm.downPaymentMax ?? null,
      monthlyPayMax: crmForm.monthlyPayMax ?? null,
      paymentMethod: crmForm.paymentMethod,
      intentLevel: crmForm.intentLevel,
      intentBasis: crmForm.intentBasis,
      blockersText: crmForm.blockersText,
      competingProjects: crmPreview.value?.suggestedCompetingProjects || [],
      nextAction: crmForm.nextAction,
      nextActionDueAt: crmForm.nextActionDueAt,
      preferences: crmForm.preferences,
      createWorkPlan: crmForm.createWorkPlan,
      workPlan: {
        title: crmForm.workPlanTitle,
        taskType: crmPreview.value?.suggestedWorkPlan?.taskType || "FOLLOW_UP",
        planDate: crmForm.workPlanDate,
        scheduledStartAt: crmForm.workPlanTime,
        priority: crmForm.workPlanPriority
      },
      writeFollowUp: crmForm.writeFollowUp,
      followUpSummary: crmForm.followUpSummary
    });
    ElMessage.success(res.message);
    emit("synced");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "回写 CRM 失败");
  } finally {
    crmApplying.value = false;
  }
}

// ==================== 4. 专属算价对比方案卡 ====================
const propLoading = ref(false);
const propForm = reactive({
  downPaymentPct: 20,
  loanYears: 30,
  annualRatePct: 3.15
});
const propData = ref<AdvisorProposalCardResponse | null>(null);

async function loadProposalCard() {
  if (!props.opportunityId) return;
  propLoading.value = true;
  try {
    propData.value = await generateAdvisorProposalCard(props.opportunityId, { ...propForm });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "生成专属算价方案卡失败");
  } finally {
    propLoading.value = false;
  }
}

// ==================== 5. 基于真实录音的 AI 刁钻客户对练 ====================
const rpLoading = ref(false);
const rpData = ref<CallRoleplayResponse | null>(null);
const rpInput = ref("");

async function startRealRoleplay() {
  rpLoading.value = true;
  rpData.value = null;
  rpInput.value = "";
  try {
    rpData.value = await runAdvisorCallRoleplay({
      callId: props.callId,
      opportunityId: props.opportunityId
    });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "启动真实客户对练失败");
  } finally {
    rpLoading.value = false;
  }
}

async function sendRoleplayTurn() {
  if (!rpInput.value.trim()) {
    ElMessage.warning("请输入你的实战回击话术");
    return;
  }
  rpLoading.value = true;
  try {
    rpData.value = await runAdvisorCallRoleplay({
      sessionId: rpData.value?.sessionId,
      callId: props.callId,
      opportunityId: props.opportunityId,
      advisorReply: rpInput.value.trim()
    });
    rpInput.value = "";
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "对练评分失败");
  } finally {
    rpLoading.value = false;
  }
}

function triggerTabLoad(tab: AdvisorAiTab) {
  if (!kbStatus.value) void loadKbStatus();
  if (tab === "agent") {
    void loadAgentHistory();
  } else if (tab === "battle" && props.opportunityId && battleData.value?.opportunityId !== props.opportunityId) {
    void loadBattleCard(false);
  } else if (tab === "crm" && props.opportunityId && crmPreview.value?.opportunityId !== props.opportunityId) {
    void loadCrmSyncPreview();
  } else if (tab === "proposal" && props.opportunityId && propData.value?.opportunityId !== props.opportunityId) {
    void loadProposalCard();
  } else if (tab === "roleplay" && (!rpData.value || rpData.value.callId !== props.callId || rpData.value.opportunityId !== props.opportunityId)) {
    void startRealRoleplay();
  }
}

watch(
  () => [props.modelValue, props.initialTab, props.opportunityId, props.callId] as const,
  ([open, tab]) => {
    if (!open) {
      stopReplyStream();
      return;
    }
    const nextTab: AdvisorAiTab = tab || (props.opportunityId ? "battle" : "agent");
    activeTab.value = nextTab;
    triggerTabLoad(nextTab);
  }
);

watch(activeTab, (t) => {
  if (props.modelValue) triggerTabLoad(t);
});
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    :title="drawerTitle"
    size="760px"
    append-to-body
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="tk-root">
      <!-- 顶部企业知识库 RAG 挂载状态条 -->
      <div class="kb-bar">
        <div class="kb-bar__left">
          <ReMicroMotionBadge v-if="kbStatus?.ready" variant="live-dot" />
          <span v-else class="kb-dot" />
          <BookOpen :size="13" class="re-lucide-icon" style="color: #0284c7" />
          <span class="kb-bar__txt">
            {{
              kbStatus?.ready
                ? `已挂载企业 RAG 知识库（${kbStatus.docCount} 份文档）`
                : "连接企业知识库…"
            }}
          </span>
        </div>
        <el-button size="small" link type="primary" :loading="kbSyncing" @click="handleSyncKb">
          <RefreshCw :size="12" class="re-lucide-icon" style="margin-right: 3px" />
          刷新索引
        </el-button>
      </div>

      <!-- 顶部 6 模式切换（含全新 一句话 AI 代办 Agent） -->
      <el-segmented
        v-model="activeTab"
        :options="[
          { label: '一句话AI代办', value: 'agent' },
          { label: '话术助手', value: 'reply' },
          { label: '跟进速览', value: 'battle', disabled: !opportunityId },
          { label: '零打字回写', value: 'crm', disabled: !opportunityId },
          { label: '算价方案卡', value: 'proposal', disabled: !opportunityId },
          { label: '实战对练', value: 'roleplay' }
        ]"
      />

      <!-- ==================== 0. 一句话 / 语音 Tool-Calling 自主执行 Agent ==================== -->
      <div v-if="activeTab === 'agent'" class="tk-pane">
        <div class="tk-card">
          <div class="tk-head">
            <span class="tk-lbl" style="margin: 0; display: inline-flex; align-items: center; gap: 6px">
              <Bot :size="14" class="re-lucide-icon" style="color: #2563eb" />
              一句话指令 · AI 自动编排并一键落库
            </span>
            <el-button
              size="small"
              :type="voiceListening ? 'danger' : 'default'"
              plain
              @click="toggleVoiceDictation"
            >
              <MicOff v-if="voiceListening" :size="13" class="re-lucide-icon" style="margin-right: 4px" />
              <Mic v-else :size="13" class="re-lucide-icon" style="margin-right: 4px" />
              {{ voiceListening ? "停止口述…" : "语音口述" }}
            </el-button>
          </div>
          <el-input
            v-model="agentInput"
            type="textarea"
            :rows="3"
            placeholder="例如：张先生刚说预算提到220万，想这周六下午3点看118平三房，帮我更新需求、匹配房源、安排带看并拟好确认微信…"
            @keydown.ctrl.enter="runAgentPlan"
          />
          <div class="sample-pills">
            <el-button
              v-for="(s, idx) in agentExamples"
              :key="idx"
              size="small"
              plain
              @click="agentInput = s"
            >
              场景示例{{ idx + 1 }}
            </el-button>
            <el-button
              type="primary"
              size="small"
              style="margin-left: auto"
              :loading="agentPlanning"
              @click="runAgentPlan"
            >
              <Sparkles :size="13" class="re-lucide-icon" style="margin-right: 4px" />
              解析并生成执行方案
            </el-button>
          </div>
        </div>

        <div v-if="agentPlanning" class="tk-card is-stream sb-blur-reveal">
          <div class="tk-head" style="margin-bottom: 0">
            <span class="sb-ai-shimmer" style="font-size: 13px; font-weight: 600">正在解析指令、匹配可售房源并编排执行步骤…</span>
            <ReMicroMotionBadge variant="ai-wave" label="规划中" />
          </div>
        </div>

        <template v-if="agentPlan">
          <div class="sb-approval-bar sb-blur-reveal">
            <div>
              <div class="tk-title">{{ agentPlan.intentSummary }}</div>
              <div class="tk-sub">
                目标客户：{{ agentPlan.resolvedCustomerName }}
                {{ agentPlan.willCreateNewCustomer ? "（将自动新建客户档案）" : agentPlan.resolvedOpportunityId ? `（机会 #${agentPlan.resolvedOpportunityId}）` : "" }}
                · 引擎：{{ agentPlan.aiSource }}
              </div>
            </div>
            <el-button
              type="primary"
              :loading="agentExecuting"
              @click="runAgentExecute"
            >
              <CheckCircle2 :size="14" class="re-lucide-icon" style="margin-right: 5px" />
              确认执行（{{ agentPlan.actions.filter((a) => a.selected).length }} 项）
            </el-button>
          </div>

          <!-- 实时匹配到的可售房源 Top3 -->
          <div v-if="agentPlan.matchedUnits?.length" class="tk-card">
            <div class="tk-lbl">已实时筛选高匹配可售房源</div>
            <div v-for="u in agentPlan.matchedUnits" :key="u.unitId" class="unit-row">
              <div>
                <strong>{{ u.projectName }} {{ u.unitLabel }}</strong>
                <span class="tk-sub" style="margin-left: 8px">{{ u.layoutText }} · {{ u.areaSqm || "-" }}㎡ · {{ u.matchReason }}</span>
              </div>
              <div style="text-align: right">
                <strong>{{ fmtWan(u.totalPrice) }}</strong>
                <div class="tk-sub">15%首付 {{ fmtWan(u.downPaymentEstimate) }} · 月供 ¥{{ Number(u.monthlyEstimate || 0).toLocaleString() }}</div>
              </div>
            </div>
          </div>

          <!-- 可勾选的 Tool-Calling 动作执行清单 (affectUI Trace 风格) -->
          <div class="tk-card sb-blur-reveal">
            <div class="tk-lbl">待确认执行动作清单（勾选后事务落库）</div>
            <div class="sb-trace-list">
              <div
                v-for="act in agentPlan.actions"
                :key="act.actionId"
                class="sb-trace-item"
                :class="{ 'is-selected': act.selected }"
              >
                <span class="sb-trace-dot" :class="act.selected ? 'is-ready' : ''" />
                <el-checkbox v-model="act.selected" />
                <div class="agent-action-body">
                  <div class="tk-head" style="margin-bottom: 2px">
                    <strong style="font-size: 13px">{{ act.title }}</strong>
                    <el-tag size="small" effect="plain">{{ act.toolType }}</el-tag>
                  </div>
                  <div class="tk-sub">{{ act.summary }}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- 执行回执 -->
          <div v-if="agentReceipt" class="tk-card is-receipt sb-blur-reveal">
            <div class="tk-lbl">{{ agentReceipt.summary }}</div>
            <div class="sb-trace-list">
              <div v-for="r in agentReceipt.receipts" :key="r.actionId" class="sb-trace-item" style="align-items: center">
                <span class="sb-trace-dot" :class="r.status === 'SUCCESS' ? 'is-ok' : r.status === 'FAILED' ? 'is-fail' : ''" />
                <span class="badge" :class="r.status === 'SUCCESS' ? 'ok' : r.status === 'FAILED' ? 'bad' : 'warn'">
                  {{ r.status === "SUCCESS" ? "成功" : r.status === "FAILED" ? "失败" : "跳过" }}
                </span>
                <span class="tk-mini" style="flex: 1">{{ r.message }}</span>
                <el-button v-if="r.jumpPath" size="small" link type="primary" @click="jumpFromReceipt(r.jumpPath)">
                  查看记录
                </el-button>
              </div>
            </div>
          </div>

          <!-- 拟好的确认微信话术 -->
          <div v-if="agentPlan.draftWechatReply" class="tk-card">
            <div class="tk-head">
              <span class="tk-lbl" style="margin: 0">已拟好客户确认微信消息</span>
              <el-button size="small" type="primary" plain @click="copyText(agentPlan.draftWechatReply, '确认微信消息')">一键复制</el-button>
            </div>
            <div class="tk-quote">{{ agentPlan.draftWechatReply }}</div>
          </div>

          <!-- 命中的知识库引用 -->
          <div v-if="agentPlan.ragCitations?.length" class="tk-card">
            <div class="tk-lbl">本次引用企业房产知识库依据</div>
            <div class="rag-cite-list">
              <div v-for="c in agentPlan.ragCitations" :key="c.citationNo" class="rag-cite-item">
                <div class="rag-cite-head">
                  <span class="rag-no">[{{ c.citationNo }}]</span>
                  <strong>《{{ c.docName }}》</strong>
                  <span class="tk-sub">P{{ c.pageNo }} · {{ c.sectionTitle }}</span>
                </div>
                <div class="rag-cite-excerpt">{{ c.excerpt }}</div>
              </div>
            </div>
          </div>
        </template>

        <div v-if="agentHistory.length" class="tk-card">
          <div class="tk-lbl">近期 AI 代办记录</div>
          <div v-for="h in agentHistory.slice(0, 5)" :key="h.planId" class="unit-row">
            <span class="tk-mini" style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
              {{ h.instruction }}
            </span>
            <span class="badge" :class="h.status === 'EXECUTED' ? 'ok' : h.status === 'FAILED' ? 'bad' : 'warn'">
              {{ h.status === "EXECUTED" ? "已执行" : h.status === "PARTIAL" ? "部分完成" : "已生成草案" }}
            </span>
          </div>
        </div>
      </div>

      <!-- ==================== 1. 30 秒极速战前简报 ==================== -->
      <div v-else-if="activeTab === 'battle'" v-loading="battleLoading" element-loading-text="正在生成30秒战前简报…" class="tk-pane">
        <template v-if="battleData">
          <div class="tk-summary">
            <div>
              <div class="tk-title">{{ battleData.oneLineStatus }}</div>
              <div class="tk-sub">
                {{ battleData.customerName }} {{ battleData.phoneMasked ? `(${battleData.phoneMasked})` : "" }}
                · 引擎：{{ battleData.aiSource.startsWith("LLM:") ? battleData.aiSource.slice(4) : "规则引擎" }}
              </div>
            </div>
            <div class="tk-right">
              <div class="tk-win" :class="battleData.winProbabilityPct >= 75 ? 'ok' : battleData.winProbabilityPct >= 50 ? 'warn' : 'bad'">
                {{ battleData.winProbabilityPct }}%
              </div>
              <el-button size="small" :loading="battleLoading" @click="loadBattleCard(true)">刷新</el-button>
            </div>
          </div>

          <div class="tk-card">
            <div class="tk-lbl">上回卡在哪里</div>
            <div class="tk-txt">{{ battleData.lastStuckPoint }}</div>
          </div>

          <div class="tk-card">
            <div class="tk-head">
              <span class="tk-lbl" style="margin: 0">开口第一句话（接通/见面照念）</span>
              <el-button size="small" type="primary" plain @click="copyText(battleData.openingHook, '开口破冰话术')">复制</el-button>
            </div>
            <div class="tk-quote">{{ battleData.openingHook }}</div>
          </div>

          <div v-if="battleData.decisionMakers?.length" class="tk-card">
            <div class="tk-lbl">家庭决策人速览</div>
            <div class="dm-grid">
              <div v-for="(m, i) in battleData.decisionMakers" :key="i" class="dm-item">
                <div class="tk-head">
                  <strong>{{ m.roleName }}</strong>
                  <span class="badge" :class="m.stance.includes('支持') ? 'ok' : m.stance.includes('卡点') ? 'bad' : 'warn'">{{ m.stance }}</span>
                </div>
                <div class="tk-mini"><span class="k">在意</span>{{ m.keyFocus }}</div>
                <div class="tk-mini"><span class="k">最怕</span>{{ m.fearPoint }}</div>
              </div>
            </div>
          </div>

          <div class="two-col">
            <div class="tk-card">
              <div class="tk-lbl">今天必问 3 个推进问题</div>
              <ol class="tk-list">
                <li v-for="(q, i) in battleData.threeMustAskQuestions" :key="i">{{ q }}</li>
              </ol>
            </div>
            <div class="tk-card">
              <div class="tk-lbl">禁区红线（千万别提）</div>
              <ul class="tk-list is-bad">
                <li v-for="(r, i) in battleData.redLinesDoNotMention" :key="i">{{ r }}</li>
              </ul>
            </div>
          </div>

          <div v-if="battleData.recommendedUnits?.length" class="tk-card">
            <div class="tk-lbl">今日主推匹配房源</div>
            <div v-for="u in battleData.recommendedUnits" :key="u.unitId" class="unit-row">
              <strong>{{ u.projectName }} {{ u.unitLabel }}</strong>
              <span class="tk-sub">{{ u.layoutText }} · {{ u.areaSqm || "-" }}㎡ · 总价 {{ fmtWan(u.totalPrice) }}</span>
            </div>
          </div>
        </template>
      </div>

      <!-- ==================== 2. 事中·微信/谈单秒回外挂（SSE 流式 + RAG 引用） ==================== -->
      <div v-else-if="activeTab === 'reply'" class="tk-pane">
        <div class="tk-card">
          <div class="tk-head" style="margin-bottom: 10px">
            <el-radio-group v-model="replyMode" size="small">
              <el-radio-button value="text">粘贴客户原话（流式）</el-radio-button>
              <el-radio-button value="screenshot">上传微信截图识图</el-radio-button>
            </el-radio-group>
            <el-select v-model="replyScene" size="small" style="width: 118px">
              <el-option label="微信聊天" value="WECHAT" />
              <el-option label="电话中" value="CALL" />
              <el-option label="现场带看" value="ONSITE" />
              <el-option label="坐下谈单" value="NEGOTIATION" />
            </el-select>
          </div>

          <template v-if="replyMode === 'text'">
            <el-input
              v-model="replyInput"
              type="textarea"
              :rows="3"
              placeholder="把客户刚发来的微信砍价、比竞品、问首付契税、嫌噪音或推脱原话贴在这里…"
            />
            <div class="sample-pills">
              <el-button
                v-for="(s, idx) in replyQuickSamples"
                :key="idx"
                size="small"
                plain
                @click="replyInput = s"
              >
                示例{{ idx + 1 }}
              </el-button>
              <el-button v-if="replyStreaming" type="danger" plain size="small" style="margin-left: auto" @click="stopReplyStream">
                停止生成
              </el-button>
              <el-button
                type="primary"
                size="small"
                :style="replyStreaming ? '' : 'margin-left: auto'"
                :loading="replyLoading"
                @click="runReplyCopilot"
              >
                <Sparkles :size="13" class="re-lucide-icon" style="margin-right: 4px" />
                流式生成 3 版回复
              </el-button>
            </div>
          </template>
          <template v-else>
            <div class="upload-bar">
              <label class="upload-trigger">
                <Upload :size="14" class="re-lucide-icon" />
                <span>{{ replyImagePreview ? "重新选择微信截图" : "上传客户微信聊天截图" }}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp,image/*" class="sr-file-input" @change="onPickReplyImage" />
              </label>
              <el-button type="primary" size="small" :loading="replyLoading" @click="runReplyCopilot">识图生成回复</el-button>
            </div>
            <img v-if="replyImagePreview" :src="replyImagePreview" alt="截图预览" class="img-preview" />
          </template>
        </div>

        <!-- SSE 流式实时状态与逐字预览 -->
        <div v-if="replyStreaming || (replyStreamText && !replyData)" class="tk-card is-stream sb-blur-reveal">
          <div class="tk-head">
            <span class="tk-lbl" :class="{ 'sb-ai-shimmer': replyStreaming }" style="margin: 0">{{ replyStreamStage || "AI 正在实时流式输出…" }}</span>
            <span class="stream-pulse">
              <ReMicroMotionBadge variant="ai-wave" label="实时流式" />
            </span>
          </div>
          <pre class="stream-pre">{{ replyStreamText }}<span v-if="replyStreaming" class="stream-cursor">|</span></pre>
        </div>

        <!-- 实时命中的企业房产知识库 RAG 引用出处 -->
        <div v-if="(replyData?.ragCitations?.length || replyStreamCitations.length)" class="tk-card">
          <div class="tk-lbl" style="display: inline-flex; align-items: center; gap: 5px">
            <BookOpen :size="13" class="re-lucide-icon" style="color: #1677ff" />
            企业房产知识库 RAG 权威依据（杜绝政策幻觉）
          </div>
          <div class="rag-cite-list">
            <div v-for="c in (replyData?.ragCitations?.length ? replyData.ragCitations : replyStreamCitations)" :key="c.citationNo" class="rag-cite-item">
              <div class="rag-cite-head">
                <span class="rag-no">[{{ c.citationNo }}]</span>
                <strong>《{{ c.docName }}》</strong>
                <span class="tk-sub">P{{ c.pageNo }} · {{ c.sectionTitle }}</span>
              </div>
              <div class="rag-cite-excerpt">{{ c.excerpt }}</div>
            </div>
          </div>
        </div>

        <template v-if="replyData">
          <div class="tk-card">
            <div class="tk-head">
              <span class="tk-lbl" style="margin: 0">潜台词拆穿 & 雷区提醒</span>
              <span class="tk-sub">{{ replyData.aiSource }}</span>
            </div>
            <div class="tk-mini"><span class="k">潜台词</span>{{ replyData.customerSubtext }}</div>
            <div class="tk-mini" style="margin-top: 6px; color: #b91c1c"><span class="k is-bad">千万别回</span>{{ replyData.doNotSay }}</div>
          </div>

          <div class="reply-stack">
            <div v-for="opt in replyData.replies" :key="opt.styleKey" class="tk-card">
              <div class="tk-head">
                <div>
                  <strong style="font-size: 13.5px">{{ opt.styleLabel }}</strong>
                  <span class="tk-sub" style="margin-left: 8px">{{ opt.strategyTip }}</span>
                </div>
                <el-button size="small" type="primary" plain @click="copyText(opt.script, opt.styleLabel)">
                  <Copy :size="12" class="re-lucide-icon" style="margin-right: 4px" />
                  一键复制
                </el-button>
              </div>
              <div class="tk-quote">{{ opt.script }}</div>
            </div>
          </div>

          <div v-if="replyData.competitorCounterCard?.length" class="tk-card">
            <div class="tk-lbl">竞品反杀硬核抓手</div>
            <ul class="tk-list">
              <li v-for="(c, i) in replyData.competitorCounterCard" :key="i">{{ c }}</li>
            </ul>
          </div>
        </template>
      </div>

      <!-- ==================== 3. 事后·零打字一键回写 CRM ==================== -->
      <div v-else-if="activeTab === 'crm'" v-loading="crmLoading" element-loading-text="正在从录音与微信提炼CRM变更…" class="tk-pane">
        <div class="tk-summary">
          <div class="tk-title">CRM 档案自动回写</div>
          <el-button size="small" :loading="crmLoading" @click="loadCrmSyncPreview">重新提取</el-button>
        </div>

        <div v-if="crmPreview" class="tk-card">
          <el-form label-width="102px" size="small">
            <el-row :gutter="10">
              <el-col :span="12">
                <el-form-item label="预算下限(元)">
                  <el-input-number v-model="crmForm.budgetMin" :step="100000" style="width: 100%" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="预算上限(元)">
                  <el-input-number v-model="crmForm.budgetMax" :step="100000" style="width: 100%" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="首付上限(元)">
                  <el-input-number v-model="crmForm.downPaymentMax" :step="100000" style="width: 100%" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="月供上限(元)">
                  <el-input-number v-model="crmForm.monthlyPayMax" :step="1000" style="width: 100%" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="意向星级">
              <el-rate v-model="crmForm.intentLevel" />
              <span class="tk-sub" style="margin-left: 8px">{{ crmForm.intentBasis }}</span>
            </el-form-item>
            <el-form-item label="核心卡点">
              <el-input v-model="crmForm.blockersText" />
            </el-form-item>
            <el-form-item label="下一步动作">
              <el-input v-model="crmForm.nextAction" />
            </el-form-item>
            <el-form-item v-if="crmForm.preferences.length" label="新增客户偏好">
              <div style="display: flex; flex-direction: column; gap: 6px; width: 100%">
                <div v-for="(p, idx) in crmForm.preferences" :key="idx" class="pref-line">
                  <el-tag size="small" effect="plain">{{ p.proposerLabel }}</el-tag>
                  <span>{{ p.content }}</span>
                  <el-button link type="danger" size="small" @click="crmForm.preferences.splice(idx, 1)">删</el-button>
                </div>
              </div>
            </el-form-item>
            <el-form-item label="自动建待办">
              <div style="width: 100%; display: flex; flex-direction: column; gap: 6px">
                <el-switch v-model="crmForm.createWorkPlan" active-text="同步写入我的今日/日程工作计划（带提前30分钟提醒）" />
                <el-input v-if="crmForm.createWorkPlan" v-model="crmForm.workPlanTitle" placeholder="待办标题" />
              </div>
            </el-form-item>
            <el-form-item label="自动写跟进">
              <div style="width: 100%; display: flex; flex-direction: column; gap: 6px">
                <el-switch v-model="crmForm.writeFollowUp" active-text="同步归档规范跟进记录并顺延保护期" />
                <el-input v-if="crmForm.writeFollowUp" v-model="crmForm.followUpSummary" type="textarea" :rows="3" />
              </div>
            </el-form-item>
          </el-form>
          <div style="display: flex; justify-content: flex-end; margin-top: 8px">
            <el-button type="primary" :loading="crmApplying" @click="submitCrmSync">一键回写 CRM 档案与待办</el-button>
          </div>
        </div>
      </div>

      <!-- ==================== 4. 客户专属《置业算价对比方案卡》 ==================== -->
      <div v-else-if="activeTab === 'proposal'" v-loading="propLoading" element-loading-text="正在拉取在售销控并测算专属置业方案…" class="tk-pane">
        <div class="prop-bar">
          <span class="tk-mini">首付</span>
          <el-select v-model="propForm.downPaymentPct" size="small" style="width: 82px">
            <el-option :value="15" label="15%" />
            <el-option :value="20" label="20%" />
            <el-option :value="30" label="30%" />
            <el-option :value="40" label="40%" />
          </el-select>
          <span class="tk-mini">年限</span>
          <el-select v-model="propForm.loanYears" size="small" style="width: 82px">
            <el-option :value="20" label="20年" />
            <el-option :value="25" label="25年" />
            <el-option :value="30" label="30年" />
          </el-select>
          <span class="tk-mini">利率%</span>
          <el-input-number v-model="propForm.annualRatePct" :min="1.5" :max="6.5" :step="0.05" :precision="2" size="small" style="width: 98px" />
          <el-button type="primary" size="small" :loading="propLoading" @click="loadProposalCard">重新测算</el-button>
          <el-button v-if="propData" type="success" size="small" plain @click="copyText(propData.wechatShareText, '专属置业算价方案')">
            复制发微信
          </el-button>
          <el-button v-if="propData" type="primary" size="small" plain @click="openProposalPoster">
            <ImageIcon :size="13" class="re-lucide-icon" style="margin-right: 4px" />
            生成微信算价海报 / GIF
          </el-button>
        </div>

        <template v-if="propData">
          <div class="proposal-sheet">
            <div class="ps-head">
              <div class="ps-title">{{ propData.headline }}</div>
              <div class="ps-meta">专属置业顾问：{{ propData.advisorName }} · 按揭口径：首付 {{ propData.downPaymentPct }}% / {{ propData.loanYears }} 年 / 利率 {{ propData.annualRatePct }}%</div>
            </div>
            <p class="tk-txt" style="margin: 10px 0">{{ propData.tailoredPitch }}</p>

            <el-table v-if="propData.units?.length" :data="propData.units" size="small" border>
              <el-table-column prop="projectName" label="项目" min-width="100" />
              <el-table-column prop="unitLabel" label="房号" width="95" />
              <el-table-column label="户型/面积" width="110">
                <template #default="{ row }">{{ row.layoutText }} · {{ row.areaSqm || "-" }}㎡</template>
              </el-table-column>
              <el-table-column label="总价" width="88">
                <template #default="{ row }"><strong>{{ fmtWan(row.totalPrice) }}</strong></template>
              </el-table-column>
              <el-table-column label="参考首付" width="90">
                <template #default="{ row }">{{ fmtWan(row.downPaymentAmount) }}</template>
              </el-table-column>
              <el-table-column label="参考月供" width="95">
                <template #default="{ row }"><strong>¥{{ Number(row.monthlyPayment || 0).toLocaleString() }}</strong></template>
              </el-table-column>
            </el-table>

            <ul v-if="propData.competitorEdge?.length" class="tk-list" style="margin-top: 10px">
              <li v-for="(e, i) in propData.competitorEdge" :key="i">{{ e }}</li>
            </ul>
          </div>

          <div class="tk-card">
            <div class="tk-head">
              <span class="tk-lbl" style="margin: 0">微信转发排版全文</span>
              <el-button size="small" type="primary" plain @click="copyText(propData.wechatShareText, '专属置业方案')">一键复制</el-button>
            </div>
            <pre class="share-pre">{{ propData.wechatShareText }}</pre>
          </div>
        </template>
      </div>

      <!-- ==================== 5. 基于真实录音的 AI 刁钻客户对练 ==================== -->
      <div v-else v-loading="rpLoading" element-loading-text="AI 教练正在生成点评与评分…" class="tk-pane">
        <template v-if="rpData">
          <div class="tk-summary">
            <div>
              <div class="tk-title">{{ rpData.personaTitle }}</div>
              <div class="tk-sub">{{ rpData.scenarioBrief }}</div>
            </div>
            <div class="tk-right">
              <el-tag v-if="rpData.roundNo > 0" :type="rpData.passed ? 'success' : 'warning'" effect="dark">
                {{ rpData.passed ? `已通关 · ${rpData.coachScore}分` : `第${rpData.roundNo}轮 · ${rpData.coachScore}分` }}
              </el-tag>
              <el-button size="small" @click="startRealRoleplay">重新开局</el-button>
            </div>
          </div>

          <div v-if="rpData.originalWeakQuote" class="tk-card">
            <div class="tk-mini"><span class="k is-bad">上次丢分点</span>{{ rpData.originalWeakQuote }}</div>
          </div>

          <div class="rp-stream">
            <div v-for="(turn, idx) in rpData.history" :key="idx" class="rp-row" :class="turn.role === 'advisor' ? 'is-adv' : 'is-buyer'">
              <div class="rp-who">
                {{ turn.role === "buyer" ? "真实客户（AI 扮演）" : "我（置业顾问）" }}
                <span v-if="turn.score != null" class="badge" :class="turn.score >= 80 ? 'ok' : 'warn'" style="margin-left: 6px">
                  {{ turn.score }}分 · {{ turn.coachTip }}
                </span>
              </div>
              <div class="rp-bubble">{{ turn.content }}</div>
            </div>
          </div>

          <div class="tk-card">
            <div class="tk-lbl">AI 教练实时点评与参考话术</div>
            <div v-for="(g, i) in rpData.coachGoodPoints" :key="'g' + i" class="tk-mini"><span class="k">亮点</span>{{ g }}</div>
            <div v-for="(gap, i) in rpData.coachGaps" :key="'b' + i" class="tk-mini" style="margin-top: 4px"><span class="k is-bad">缺口</span>{{ gap }}</div>
            <div v-if="rpData.championCounterScript" class="tk-quote" style="margin-top: 8px">
              <div class="tk-head" style="margin-bottom: 4px">
                <strong style="font-size: 12px; color: #1d4ed8">参考应对话术</strong>
                <el-button size="small" link type="primary" @click="copyText(rpData.championCounterScript, '参考应对话术')">复制</el-button>
              </div>
              {{ rpData.championCounterScript }}
            </div>
          </div>

          <div v-if="rpData.ragCitations?.length" class="tk-card">
            <div class="tk-lbl">本轮引用的企业知识库话术依据</div>
            <div class="rag-cite-list">
              <div v-for="c in rpData.ragCitations" :key="c.citationNo" class="rag-cite-item">
                <div class="rag-cite-head">
                  <span class="rag-no">[{{ c.citationNo }}]</span>
                  <strong>《{{ c.docName }}》</strong>
                  <span class="tk-sub">P{{ c.pageNo }} · {{ c.sectionTitle }}</span>
                </div>
                <div class="rag-cite-excerpt">{{ c.excerpt }}</div>
              </div>
            </div>
          </div>

          <div class="rp-composer">
            <el-input
              v-model="rpInput"
              type="textarea"
              :rows="2"
              placeholder="输入你的现场回击话术（≥80分即通关，Ctrl+Enter 发送）…"
              @keydown.ctrl.enter="sendRoleplayTurn"
            />
            <el-button type="primary" :loading="rpLoading" @click="sendRoleplayTurn">发送回击并评分</el-button>
          </div>
        </template>
      </div>
    </div>
    <ReSalesPosterDialog v-model="posterVisible" :payload="posterPayload" />
  </el-drawer>
</template>

<style scoped>
.tk-root { display: flex; flex-direction: column; gap: 14px; color: #0f172a; }
.tk-pane { display: flex; flex-direction: column; gap: 12px; min-height: 240px; }
.tk-summary {
  display: flex; justify-content: space-between; align-items: center; gap: 12px;
  padding: 12px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; flex-wrap: wrap;
}
.tk-title { font-size: 15px; font-weight: 600; color: #0f172a; }
.tk-sub { font-size: 12px; color: #64748b; margin-top: 2px; }
.tk-right { display: flex; align-items: center; gap: 10px; }
.tk-win { font-size: 22px; font-weight: 700; }
.tk-win.ok { color: #16a34a; }
.tk-win.warn { color: #d97706; }
.tk-win.bad { color: #dc2626; }
.tk-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; }
.tk-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
.tk-lbl { font-size: 13px; font-weight: 600; color: #334155; margin-bottom: 8px; }
.tk-txt { font-size: 13.5px; color: #1e293b; line-height: 1.65; }
.tk-mini { font-size: 12.5px; color: #334155; line-height: 1.6; }
.tk-quote {
  background: rgba(37, 99, 235, 0.04); border: 1px solid rgba(37, 99, 235, 0.14); padding: 10px 12px;
  border-radius: 8px; font-size: 13px; color: #0f172a; line-height: 1.65;
}
.upload-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.upload-trigger {
  display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 8px;
  border: 1px dashed #cbd5e1; background: #f8fafc; color: #334155; font-size: 12.5px; font-weight: 500;
  cursor: pointer; transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease;
}
.upload-trigger:hover { border-color: #2563eb; color: #2563eb; background: #eff6ff; }
.sr-file-input { display: none; }
.k {
  display: inline-block; font-size: 11px; font-weight: 600; color: #475569;
  background: #e2e8f0; padding: 0 6px; border-radius: 4px; margin-right: 6px;
}
.k.is-bad { background: #fee2e2; color: #b91c1c; }
.badge { font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; }
.badge.ok { background: #dcfce7; color: #15803d; }
.badge.warn { background: #fef3c7; color: #b45309; }
.badge.bad { background: #fee2e2; color: #b91c1c; }
.dm-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
.dm-item { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; }
.two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
.tk-list { margin: 0; padding-left: 18px; font-size: 13px; color: #1e293b; line-height: 1.7; }
.tk-list.is-bad li::marker { color: #dc2626; }
.unit-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
.unit-row:last-child { border-bottom: none; }
.sample-pills { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
.img-preview { margin-top: 8px; max-height: 180px; border-radius: 6px; border: 1px solid #e2e8f0; display: block; }
.reply-stack { display: flex; flex-direction: column; gap: 10px; }
.pref-line { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #1e293b; }
.prop-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; }
.proposal-sheet { background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 16px; }
.ps-head { border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
.ps-title { font-size: 16px; font-weight: 700; color: #0f172a; }
.ps-meta { font-size: 12px; color: #64748b; margin-top: 4px; }
.share-pre { margin: 0; white-space: pre-wrap; font-family: inherit; font-size: 13px; color: #1e293b; line-height: 1.65; background: #f8fafc; padding: 10px 12px; border-radius: 6px; }
.rp-stream { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; max-height: 280px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.rp-row { display: flex; flex-direction: column; max-width: 86%; }
.rp-row.is-buyer { align-self: flex-start; }
.rp-row.is-adv { align-self: flex-end; align-items: flex-end; }
.rp-who { font-size: 11.5px; color: #64748b; margin-bottom: 3px; }
.rp-bubble { padding: 9px 12px; border-radius: 8px; font-size: 13px; line-height: 1.55; background: #fff; border: 1px solid #e2e8f0; }
.rp-row.is-adv .rp-bubble { background: #dcfce7; border-color: #bbf7d0; }
.rp-composer { display: flex; gap: 8px; align-items: flex-end; }
.kb-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 12px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 8px; font-size: 12px; color: #0369a1;
}
.kb-bar__left { display: flex; align-items: center; gap: 7px; min-width: 0; }
.kb-bar__txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kb-dot { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; flex-shrink: 0; }
.kb-dot.on { background: #10b981; }
.agent-action-list { display: flex; flex-direction: column; gap: 8px; }
.agent-action-row {
  display: flex; align-items: flex-start; gap: 10px; padding: 8px 10px;
  background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;
}
.agent-action-body { flex: 1; min-width: 0; }
.tk-card.is-receipt { background: #f0fdf4; border-color: #bbf7d0; }
.receipt-list { display: flex; flex-direction: column; gap: 6px; }
.receipt-row { display: flex; align-items: center; gap: 8px; }
.tk-card.is-stream { background: #f8fafc; border-color: #bfdbfe; }
.stream-pulse { font-size: 11px; font-weight: 600; color: #1677ff; background: #eff6ff; padding: 2px 8px; border-radius: 99px; }
.stream-pre { margin: 0; white-space: pre-wrap; font-family: inherit; font-size: 13px; line-height: 1.65; color: #0f172a; }
.stream-cursor { display: inline-block; margin-left: 2px; color: #1677ff; animation: blink 1s step-end infinite; }
@keyframes blink { 50% { opacity: 0; } }
.rag-cite-list { display: flex; flex-direction: column; gap: 8px; }
.rag-cite-item { padding: 9px 11px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
.rag-cite-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12.5px; color: #0f172a; }
.rag-no { font-weight: 700; color: #1677ff; }
.rag-cite-excerpt { margin-top: 4px; font-size: 12px; color: #475569; line-height: 1.55; }
</style>
