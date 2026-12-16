<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import { reGet, rePost, reUploadFile } from "../../utils/re-queues";

export type MobileAdvisorAiTab = "agent" | "battle" | "reply" | "crm" | "proposal" | "roleplay";

const props = defineProps<{
  visible: boolean;
  initialTab?: MobileAdvisorAiTab;
  opportunityId?: number;
  callId?: number;
  customerName?: string;
}>();

const emit = defineEmits<{
  "update:visible": [val: boolean];
  synced: [];
}>();

const tab = ref<MobileAdvisorAiTab>(props.initialTab || "agent");

// 0. 一句话 AI 指令代办 Agent
const agentInput = ref("");
const agentPlanning = ref(false);
const agentExecuting = ref(false);
const agentPlan = ref<any>(null);
const agentReceipt = ref<any>(null);

async function planMobileAgent() {
  if (!agentInput.value.trim()) {
    uni.showToast({ title: "请输入一句业务指令", icon: "none" });
    return;
  }
  agentPlanning.value = true;
  agentReceipt.value = null;
  try {
    agentPlan.value = await rePost("ai/advisor/agent/plan", {
      instruction: agentInput.value.trim(),
      opportunityId: props.opportunityId
    });
  } catch (e: any) {
    uni.showToast({ title: e?.message || "解析指令失败", icon: "none" });
  } finally {
    agentPlanning.value = false;
  }
}

async function executeMobileAgent() {
  if (!agentPlan.value) return;
  const actions = (agentPlan.value.actions || []).map((a: any) => ({
    actionId: a.actionId,
    toolType: a.toolType,
    selected: Boolean(a.selected),
    params: a.params || {}
  }));
  if (!actions.some((a: any) => a.selected)) {
    uni.showToast({ title: "请至少勾选一项动作", icon: "none" });
    return;
  }
  agentExecuting.value = true;
  try {
    agentReceipt.value = await rePost("ai/advisor/agent/execute", {
      planId: agentPlan.value.planId,
      opportunityId: agentPlan.value.resolvedOpportunityId ?? props.opportunityId,
      actions
    });
    uni.showToast({ title: agentReceipt.value?.summary || "已执行落库", icon: "success" });
    emit("synced");
  } catch (e: any) {
    uni.showToast({ title: e?.message || "执行失败", icon: "none" });
  } finally {
    agentExecuting.value = false;
  }
}

function close() {
  emit("update:visible", false);
}

function copyText(txt: string, label = "话术") {
  if (!txt) return;
  uni.setClipboardData({
    data: txt,
    success: () => uni.showToast({ title: `${label}已复制`, icon: "success" })
  });
}

function fmtWan(n?: number | null): string {
  if (n == null || Number(n) <= 0) return "-";
  const v = Number(n);
  return v >= 10000 ? `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万` : `${Math.round(v)}元`;
}

// 1. 30秒战前卡
const battleLoading = ref(false);
const battleData = ref<any>(null);
async function loadBattle(refresh = false) {
  if (!props.opportunityId) return;
  battleLoading.value = true;
  try {
    battleData.value = await reGet<any>(
      `ai/advisor/opportunities/${props.opportunityId}/battle-card`,
      refresh ? { refresh: true } : undefined
    );
  } catch (e: any) {
    uni.showToast({ title: e?.message || "加载战前简报失败", icon: "none" });
  } finally {
    battleLoading.value = false;
  }
}

// 2. 秒回外挂（文字 + 截图识图）
const replyLoading = ref(false);
const replyInput = ref("");
const replyScene = ref("WECHAT");
const replyData = ref<any>(null);

async function runReplyText() {
  if (!replyInput.value.trim()) {
    uni.showToast({ title: "请输入客户刚发来的原话", icon: "none" });
    return;
  }
  replyLoading.value = true;
  try {
    replyData.value = await rePost("ai/advisor/reply-copilot", {
      opportunityId: props.opportunityId,
      customerMessage: replyInput.value.trim(),
      scene: replyScene.value
    });
  } catch (e: any) {
    uni.showToast({ title: e?.message || "生成回复失败", icon: "none" });
  } finally {
    replyLoading.value = false;
  }
}

function runReplyScreenshot() {
  uni.chooseImage({
    count: 1,
    sizeType: ["compressed", "original"],
    sourceType: ["album", "camera"],
    success: async (pick) => {
      const filePath = pick.tempFilePaths?.[0];
      if (!filePath) return;
      replyLoading.value = true;
      uni.showLoading({ title: "AI 识图生成3版回复…" });
      try {
        const form: Record<string, string> = { scene: replyScene.value };
        if (props.opportunityId) form.opportunityId = String(props.opportunityId);
        replyData.value = await reUploadFile<any>("ai/advisor/reply-copilot/screenshot", filePath, form);
      } catch (e: any) {
        uni.showToast({ title: e?.message || "截图识图失败", icon: "none" });
      } finally {
        uni.hideLoading();
        replyLoading.value = false;
      }
    }
  });
}

// 3. 零打字一键回写 CRM
const crmLoading = ref(false);
const crmSaving = ref(false);
const crmData = ref<any>(null);
const crmForm = reactive({
  budgetMin: "",
  budgetMax: "",
  blockersText: "",
  nextAction: "",
  workPlanTitle: "",
  followUpSummary: "",
  createWorkPlan: true,
  writeFollowUp: true
});

async function loadCrmPreview() {
  if (!props.opportunityId) return;
  crmLoading.value = true;
  try {
    const res = await reGet<any>(`ai/advisor/opportunities/${props.opportunityId}/crm-sync-preview`);
    crmData.value = res;
    crmForm.budgetMin = res.suggestedBudgetMin ? String(res.suggestedBudgetMin) : "";
    crmForm.budgetMax = res.suggestedBudgetMax ? String(res.suggestedBudgetMax) : "";
    crmForm.blockersText = res.suggestedBlockersText || "";
    crmForm.nextAction = res.suggestedNextAction || "";
    crmForm.workPlanTitle = res.suggestedWorkPlan?.title || "";
    crmForm.followUpSummary = res.suggestedFollowUpSummary || "";
  } catch (e: any) {
    uni.showToast({ title: e?.message || "提炼CRM变更失败", icon: "none" });
  } finally {
    crmLoading.value = false;
  }
}

async function applyCrmSync() {
  if (!props.opportunityId || !crmData.value) return;
  crmSaving.value = true;
  try {
    const res: any = await rePost(`ai/advisor/opportunities/${props.opportunityId}/crm-sync-apply`, {
      budgetMin: crmForm.budgetMin ? Number(crmForm.budgetMin) : null,
      budgetMax: crmForm.budgetMax ? Number(crmForm.budgetMax) : null,
      downPaymentMax: crmData.value.suggestedDownPaymentMax ?? null,
      monthlyPayMax: crmData.value.suggestedMonthlyPayMax ?? null,
      paymentMethod: crmData.value.suggestedPaymentMethod,
      intentLevel: crmData.value.suggestedIntentLevel,
      intentBasis: crmData.value.suggestedIntentBasis,
      blockersText: crmForm.blockersText,
      competingProjects: crmData.value.suggestedCompetingProjects || [],
      nextAction: crmForm.nextAction,
      nextActionDueAt: crmData.value.suggestedNextActionDueAt,
      preferences: crmData.value.newPreferences || [],
      createWorkPlan: crmForm.createWorkPlan,
      workPlan: {
        ...(crmData.value.suggestedWorkPlan || {}),
        title: crmForm.workPlanTitle
      },
      writeFollowUp: crmForm.writeFollowUp,
      followUpSummary: crmForm.followUpSummary
    });
    uni.showToast({ title: res?.message || "已一键回写CRM", icon: "success" });
    emit("synced");
  } catch (e: any) {
    uni.showToast({ title: e?.message || "回写失败", icon: "none" });
  } finally {
    crmSaving.value = false;
  }
}

// 4. 算价方案卡
const propLoading = ref(false);
const dpPct = ref(20);
const propData = ref<any>(null);
async function loadProposal() {
  if (!props.opportunityId) return;
  propLoading.value = true;
  try {
    propData.value = await rePost(`ai/advisor/opportunities/${props.opportunityId}/proposal-card`, {
      downPaymentPct: dpPct.value,
      loanYears: 30,
      annualRatePct: 3.15
    });
  } catch (e: any) {
    uni.showToast({ title: e?.message || "测算方案失败", icon: "none" });
  } finally {
    propLoading.value = false;
  }
}

// 5. 真实客户 AI 对练
const rpLoading = ref(false);
const rpData = ref<any>(null);
const rpInput = ref("");

async function startRoleplay() {
  rpLoading.value = true;
  rpData.value = null;
  rpInput.value = "";
  try {
    rpData.value = await rePost("ai/advisor/call-roleplay", {
      callId: props.callId,
      opportunityId: props.opportunityId
    });
  } catch (e: any) {
    uni.showToast({ title: e?.message || "启动对练失败", icon: "none" });
  } finally {
    rpLoading.value = false;
  }
}

async function sendRoleplay() {
  if (!rpInput.value.trim()) {
    uni.showToast({ title: "请输入你的回应话术", icon: "none" });
    return;
  }
  rpLoading.value = true;
  try {
    rpData.value = await rePost("ai/advisor/call-roleplay", {
      sessionId: rpData.value?.sessionId,
      callId: props.callId,
      opportunityId: props.opportunityId,
      advisorReply: rpInput.value.trim()
    });
    rpInput.value = "";
  } catch (e: any) {
    uni.showToast({ title: e?.message || "对练失败", icon: "none" });
  } finally {
    rpLoading.value = false;
  }
}

function triggerLoad(t: MobileAdvisorAiTab) {
  if (t === "battle" && props.opportunityId && battleData.value?.opportunityId !== props.opportunityId) {
    void loadBattle(false);
  } else if (t === "crm" && props.opportunityId && crmData.value?.opportunityId !== props.opportunityId) {
    void loadCrmPreview();
  } else if (t === "proposal" && props.opportunityId && propData.value?.opportunityId !== props.opportunityId) {
    void loadProposal();
  } else if (t === "roleplay" && (!rpData.value || rpData.value.callId !== props.callId || rpData.value.opportunityId !== props.opportunityId)) {
    void startRoleplay();
  }
}

watch(
  () => [props.visible, props.initialTab, props.opportunityId, props.callId] as const,
  ([open, next]) => {
    if (!open) return;
    const target: MobileAdvisorAiTab = next || (props.opportunityId ? "battle" : "reply");
    tab.value = target;
    triggerLoad(target);
  }
);

watch(tab, (t) => {
  if (props.visible) triggerLoad(t);
});
</script>

<template>
  <view v-if="visible" class="mai-mask" @click.self="close">
    <view class="mai-sheet">
      <view class="mai-top">
        <text class="mai-title">顾问 AI 副驾驶{{ customerName ? ` · ${customerName}` : "" }}</text>
        <button size="mini" class="mai-close" @click="close">关闭</button>
      </view>

      <view class="mai-tabs">
        <button class="mtab" :class="{ on: tab === 'agent' }" @click="tab = 'agent'">AI代办</button>
        <button class="mtab" :class="{ on: tab === 'reply' }" @click="tab = 'reply'">秒回外挂</button>
        <button v-if="opportunityId" class="mtab" :class="{ on: tab === 'battle' }" @click="tab = 'battle'">战前卡</button>
        <button v-if="opportunityId" class="mtab" :class="{ on: tab === 'crm' }" @click="tab = 'crm'">回写CRM</button>
        <button v-if="opportunityId" class="mtab" :class="{ on: tab === 'proposal' }" @click="tab = 'proposal'">方案卡</button>
        <button class="mtab" :class="{ on: tab === 'roleplay' }" @click="tab = 'roleplay'">客户对练</button>
      </view>

      <scroll-view scroll-y class="mai-body">
        <!-- 0. 一句话 AI 指令代办 Agent -->
        <view v-if="tab === 'agent'" class="sec">
          <view class="card">
            <text class="lbl">一句话业务指令（AI 自动编排并一键落库）</text>
            <textarea
              v-model="agentInput"
              class="area"
              placeholder="如：张先生预算提到220万，这周六下午3点看118平三房，帮我更新需求、匹配房源、安排带看并写确认微信"
            />
            <view class="btn-row">
              <button
                size="mini"
                class="btn-soft"
                @click="agentInput = '张先生预算提到220万，周六下午3点看118平三房，更新需求、匹配房源并约带看'"
              >
                填入示例
              </button>
              <button size="mini" class="btn-pri" :disabled="agentPlanning" @click="planMobileAgent">
                {{ agentPlanning ? "解析中…" : "生成执行方案" }}
              </button>
            </view>
          </view>

          <template v-if="agentPlan">
            <view class="card">
              <text class="strong">{{ agentPlan.intentSummary }}</text>
              <text class="sub">目标客户：{{ agentPlan.resolvedCustomerName }} · {{ agentPlan.aiSource }}</text>
            </view>

            <view v-if="agentPlan.matchedUnits?.length" class="card">
              <text class="lbl">匹配可售房源</text>
              <view v-for="u in agentPlan.matchedUnits" :key="u.unitId" class="dm-box">
                <text class="strong">{{ u.projectName }} {{ u.unitLabel }}（{{ fmtWan(u.totalPrice) }}）</text>
                <text class="sub">{{ u.layoutText }} · {{ u.areaSqm || "-" }}㎡ · 15%首付 {{ fmtWan(u.downPaymentEstimate) }}</text>
              </view>
            </view>

            <view class="card">
              <text class="lbl">待执行动作（点选开关）</text>
              <view
                v-for="act in agentPlan.actions || []"
                :key="act.actionId"
                class="dm-box"
                @click="act.selected = !act.selected"
              >
                <view class="row-between">
                  <text class="strong">{{ act.selected ? "☑ " : "☐ " }}{{ act.title }}</text>
                  <text class="sub">{{ act.toolType }}</text>
                </view>
                <text class="sub">{{ act.summary }}</text>
              </view>
              <button class="btn-full" :disabled="agentExecuting" @click="executeMobileAgent">
                {{ agentExecuting ? "正在事务落库…" : "一键确认执行选中项" }}
              </button>
            </view>

            <view v-if="agentReceipt" class="card">
              <text class="strong">{{ agentReceipt.summary }}</text>
              <text v-for="r in agentReceipt.receipts || []" :key="r.actionId" class="sub">
                [{{ r.status }}] {{ r.message }}
              </text>
            </view>

            <view v-if="agentPlan.draftWechatReply" class="card">
              <view class="row-between">
                <text class="lbl">确认微信话术</text>
                <button size="mini" class="btn-pri" @click="copyText(agentPlan.draftWechatReply, '确认微信')">复制</button>
              </view>
              <text class="quote">{{ agentPlan.draftWechatReply }}</text>
            </view>

            <view v-if="agentPlan.ragCitations?.length" class="card">
              <text class="lbl">引用企业房产知识库依据</text>
              <text v-for="c in agentPlan.ragCitations" :key="c.citationNo" class="sub">
                [{{ c.citationNo }}] 《{{ c.docName }}》P{{ c.pageNo }}：{{ c.excerpt }}
              </text>
            </view>
          </template>
        </view>

        <!-- 1. 30秒战前卡 -->
        <view v-else-if="tab === 'battle'" class="sec">
          <view v-if="battleLoading && !battleData" class="empty">正在生成30秒战前简报…</view>
          <template v-else-if="battleData">
            <view class="card">
              <view class="row-between">
                <text class="strong">{{ battleData.oneLineStatus }}</text>
                <text class="win">胜率 {{ battleData.winProbabilityPct }}%</text>
              </view>
              <text class="sub">上回卡点：{{ battleData.lastStuckPoint }}</text>
            </view>
            <view class="card">
              <view class="row-between">
                <text class="lbl">开口第一句</text>
                <button size="mini" class="btn-pri" @click="copyText(battleData.openingHook, '开口话术')">复制</button>
              </view>
              <text class="quote">{{ battleData.openingHook }}</text>
            </view>
            <view v-if="battleData.decisionMakers?.length" class="card">
              <text class="lbl">家庭决策人</text>
              <view v-for="(m, i) in battleData.decisionMakers" :key="i" class="dm-box">
                <text class="strong">{{ m.roleName }}（{{ m.stance }}）</text>
                <text class="sub">在意：{{ m.keyFocus }} ｜ 最怕：{{ m.fearPoint }}</text>
              </view>
            </view>
            <view class="card">
              <text class="lbl">今日必问 3 题</text>
              <text v-for="(q, i) in battleData.threeMustAskQuestions || []" :key="i" class="txt">{{ i + 1 }}. {{ q }}</text>
            </view>
            <view class="card">
              <text class="lbl">禁区红线（别提）</text>
              <text v-for="(r, i) in battleData.redLinesDoNotMention || []" :key="i" class="txt danger">• {{ r }}</text>
            </view>
          </template>
        </view>

        <!-- 2. 秒回外挂 -->
        <view v-else-if="tab === 'reply'" class="sec">
          <view class="card">
            <text class="lbl">粘贴客户微信原话，或直接传微信截图</text>
            <textarea v-model="replyInput" class="area" placeholder="如：隔壁盘便宜30万，你们凭啥这么贵？" />
            <view class="btn-row">
              <button size="mini" class="btn-pri" :disabled="replyLoading" @click="runReplyText">
                {{ replyLoading ? "生成中…" : "3秒出3版回复" }}
              </button>
              <button size="mini" class="btn-soft" :disabled="replyLoading" @click="runReplyScreenshot">传微信截图识图</button>
            </view>
          </view>

          <template v-if="replyData">
            <view v-if="replyData.ragCitations?.length" class="card">
              <text class="lbl">企业房产知识库 RAG 依据</text>
              <text v-for="c in replyData.ragCitations" :key="c.citationNo" class="sub">
                [{{ c.citationNo }}] 《{{ c.docName }}》P{{ c.pageNo }} · {{ c.sectionTitle }}
              </text>
            </view>
            <view class="card">
              <text class="lbl">潜台词 & 雷区</text>
              <text class="txt">潜台词：{{ replyData.customerSubtext }}</text>
              <text class="txt danger">千万别回：{{ replyData.doNotSay }}</text>
            </view>
            <view v-for="opt in replyData.replies || []" :key="opt.styleKey" class="card">
              <view class="row-between">
                <text class="strong">{{ opt.styleLabel }}</text>
                <button size="mini" class="btn-pri" @click="copyText(opt.script, opt.styleLabel)">复制发微信</button>
              </view>
              <text class="sub">{{ opt.strategyTip }}</text>
              <text class="quote">{{ opt.script }}</text>
            </view>
          </template>
        </view>

        <!-- 3. 零打字回写CRM -->
        <view v-else-if="tab === 'crm'" class="sec">
          <view v-if="crmLoading && !crmData" class="empty">正在从录音与微信提炼CRM变更…</view>
          <view v-else-if="crmData" class="card">
            <text class="lbl">AI 自动提炼档案变更（核对后一键同步）</text>
            <view class="field-row"><text class="sub">预算下限(元)</text><input v-model="crmForm.budgetMin" class="inp" type="number" /></view>
            <view class="field-row"><text class="sub">预算上限(元)</text><input v-model="crmForm.budgetMax" class="inp" type="number" /></view>
            <text class="sub">核心卡点</text>
            <input v-model="crmForm.blockersText" class="inp" />
            <text class="sub">下一步动作</text>
            <input v-model="crmForm.nextAction" class="inp" />
            <text class="sub">自动创建待办</text>
            <input v-model="crmForm.workPlanTitle" class="inp" />
            <text class="sub">自动归档跟进纪要</text>
            <textarea v-model="crmForm.followUpSummary" class="area" />
            <button class="btn-full" :disabled="crmSaving" @click="applyCrmSync">
              {{ crmSaving ? "正在写入CRM…" : "一键回写 CRM 档案与待办" }}
            </button>
          </view>
        </view>

        <!-- 4. 专属算价方案卡 -->
        <view v-else-if="tab === 'proposal'" class="sec">
          <view class="card">
            <view class="btn-row">
              <button size="mini" class="pill" :class="{ on: dpPct === 15 }" @click="dpPct = 15; loadProposal()">15%首付</button>
              <button size="mini" class="pill" :class="{ on: dpPct === 20 }" @click="dpPct = 20; loadProposal()">20%首付</button>
              <button size="mini" class="pill" :class="{ on: dpPct === 30 }" @click="dpPct = 30; loadProposal()">30%首付</button>
              <button v-if="propData" size="mini" class="btn-pri" @click="copyText(propData.wechatShareText, '专属置业方案')">复制发微信</button>
            </view>
          </view>
          <view v-if="propLoading && !propData" class="empty">正在拉取销控测算专属置业方案…</view>
          <template v-else-if="propData">
            <view class="card">
              <text class="strong">{{ propData.headline }}</text>
              <text class="txt">{{ propData.tailoredPitch }}</text>
              <view v-for="u in propData.units || []" :key="u.unitId" class="dm-box">
                <text class="strong">{{ u.projectName }} {{ u.unitLabel }} · {{ fmtWan(u.totalPrice) }}</text>
                <text class="sub">{{ u.layoutText }} {{ u.areaSqm || "-" }}㎡ ｜ 首付 {{ fmtWan(u.downPaymentAmount) }} ｜ 月供 ¥{{ u.monthlyPayment }}</text>
              </view>
            </view>
            <view class="card">
              <text class="lbl">微信转发排版全文</text>
              <text class="quote">{{ propData.wechatShareText }}</text>
            </view>
          </template>
        </view>

        <!-- 5. 真实客户 AI 对练 -->
        <view v-else class="sec">
          <view v-if="rpLoading && !rpData" class="empty">正在还原真实客户抗性开局…</view>
          <template v-else-if="rpData">
            <view class="card">
              <view class="row-between">
                <text class="strong">{{ rpData.personaTitle }}</text>
                <text v-if="rpData.roundNo > 0" class="win">{{ rpData.passed ? `通关 ${rpData.coachScore}分` : `${rpData.coachScore}分` }}</text>
              </view>
              <text class="sub">{{ rpData.scenarioBrief }}</text>
            </view>
            <view class="card">
              <view v-for="(h, i) in rpData.history || []" :key="i" class="rp-turn" :class="h.role === 'advisor' ? 'adv' : 'buyer'">
                <text class="sub">{{ h.role === "buyer" ? "真实客户" : `我${h.score != null ? ` (${h.score}分)` : ""}` }}</text>
                <text class="txt">{{ h.content }}</text>
              </view>
            </view>
            <view v-if="rpData.championCounterScript" class="card">
              <view class="row-between">
                <text class="lbl">销冠示范回击</text>
                <button size="mini" class="btn-soft" @click="copyText(rpData.championCounterScript, '销冠示范回击')">复制</button>
              </view>
              <text class="quote">{{ rpData.championCounterScript }}</text>
            </view>
            <view class="card">
              <textarea v-model="rpInput" class="area" placeholder="输入你的现场回击话术（≥80分通关）…" />
              <button class="btn-full" :disabled="rpLoading" @click="sendRoleplay">
                {{ rpLoading ? "AI 教练评分中…" : "发送回击并评分" }}
              </button>
            </view>
          </template>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped>
.mai-mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55); z-index: 999; display: flex; align-items: flex-end; }
.mai-sheet { width: 100%; height: 88vh; background: #f8fafc; border-radius: 16px 16px 0 0; display: flex; flex-direction: column; overflow: hidden; }
.mai-top { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; background: #fff; border-bottom: 1px solid #e2e8f0; }
.mai-title { font-size: 15px; font-weight: 700; color: #0f172a; }
.mai-close { margin: 0; background: #f1f5f9; color: #334155; border-radius: 6px; }
.mai-tabs { display: flex; gap: 6px; padding: 8px 12px; background: #fff; border-bottom: 1px solid #e2e8f0; }
.mtab { flex: 1; margin: 0; height: 32px; line-height: 32px; font-size: 12px; padding: 0; border-radius: 8px; background: #f1f5f9; color: #475569; }
.mtab.on { background: #0f172a; color: #fff; font-weight: 600; }
.mai-body { flex: 1; padding: 10px 12px; box-sizing: border-box; }
.sec { display: flex; flex-direction: column; gap: 10px; padding-bottom: 24px; }
.card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.row-between { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.strong { font-size: 13.5px; font-weight: 600; color: #0f172a; }
.lbl { font-size: 12.5px; font-weight: 600; color: #334155; }
.txt { font-size: 13px; color: #1e293b; line-height: 1.6; }
.txt.danger { color: #dc2626; }
.sub { font-size: 12px; color: #64748b; line-height: 1.5; }
.win { font-size: 14px; font-weight: 700; color: #16a34a; }
.quote { background: #f8fafc; border-left: 3px solid #2563eb; padding: 8px 10px; border-radius: 4px; font-size: 12.5px; color: #0f172a; line-height: 1.6; white-space: pre-wrap; }
.dm-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px; display: flex; flex-direction: column; gap: 2px; }
.area { width: 100%; min-height: 68px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px 8px; font-size: 13px; background: #fff; box-sizing: border-box; }
.inp { width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; font-size: 13px; background: #fff; box-sizing: border-box; }
.field-row { display: flex; flex-direction: column; gap: 3px; }
.btn-row { display: flex; gap: 6px; flex-wrap: wrap; }
.btn-pri { margin: 0; background: #2563eb; color: #fff; border-radius: 6px; }
.btn-soft { margin: 0; background: #eff6ff; color: #1d4ed8; border-radius: 6px; }
.btn-full { width: 100%; height: 38px; line-height: 38px; background: #0f172a; color: #fff; font-size: 13px; border-radius: 8px; margin-top: 4px; }
.pill { margin: 0; background: #f1f5f9; color: #475569; border-radius: 999px; }
.pill.on { background: #2563eb; color: #fff; }
.empty { text-align: center; padding: 28px 0; color: #64748b; font-size: 13px; }
.rp-turn { padding: 8px 10px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 2px; }
.rp-turn.adv { background: #dcfce7; border-color: #bbf7d0; }
</style>
