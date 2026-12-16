<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { CopyDocument, MagicStick, Refresh, UserFilled } from "@element-plus/icons-vue";
import { generateReDealCopilot, type ReAiDealCopilot } from "@/api/modules/real-estate";

const props = defineProps<{
  modelValue: boolean;
  opportunityId?: number | null;
  opportunityTitle?: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
}>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const loading = ref(false);
const data = ref<ReAiDealCopilot | null>(null);
const errorText = ref("");

const temperatureMeta = computed(() => {
  const t = data.value?.temperature || "";
  if (t === "HOT") return { label: "高热冲刺 · 黄金逼定窗", type: "success" as const };
  if (t === "WARM") return { label: "稳步升温 · 重点推进", type: "primary" as const };
  if (t === "AT_RISK") return { label: "流失高危 · 急需救单", type: "danger" as const };
  return { label: "冷却观望 · 需破冰激活", type: "warning" as const };
});

async function runCopilot() {
  if (!props.opportunityId) return;
  loading.value = true;
  errorText.value = "";
  try {
    data.value = await generateReDealCopilot(props.opportunityId);
  } catch (e: any) {
    errorText.value = e?.response?.data?.message || e?.message || "生成 AI 签单诊断失败";
  } finally {
    loading.value = false;
  }
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`已复制${label}`);
  } catch {
    ElMessage.warning("请手动选中文本复制");
  }
}

watch(
  () => [props.modelValue, props.opportunityId] as const,
  ([open, id]) => {
    if (open && id) {
      if (data.value?.opportunityId !== id) {
        data.value = null;
      }
      void runCopilot();
    }
  }
);
</script>

<template>
  <el-drawer v-model="visible" size="680px" destroy-on-close>
    <template #header>
      <div class="copilot-head">
        <div class="copilot-head__title">
          <el-icon class="copilot-spark"><MagicStick /></el-icon>
          <span>AI 签单副驾驶 · {{ opportunityTitle || data?.opportunityTitle || "客户商机" }}</span>
        </div>
        <el-button size="small" :loading="loading" :icon="Refresh" @click="runCopilot">重新诊断</el-button>
      </div>
    </template>

    <div v-loading="loading" class="copilot-body">
      <el-alert v-if="errorText" type="error" :title="errorText" :closable="false" style="margin-bottom: 12px" />

      <template v-if="data">
        <!-- 1. 动态赢单率与温度 -->
        <section class="copilot-hero">
          <div class="copilot-score-ring">
            <span class="copilot-score-num">{{ data.winProbability }}%</span>
            <span class="copilot-score-cap">预测赢单率</span>
          </div>
          <div class="copilot-hero__meta">
            <div class="copilot-hero__tags">
              <el-tag :type="temperatureMeta.type" effect="dark" round>{{ temperatureMeta.label }}</el-tag>
              <el-tag size="small" effect="plain">
                {{ data.aiSource === "LLM" ? `大模型 · ${data.modelId}` : "实时量化推理引擎" }}
              </el-tag>
            </div>
            <p class="copilot-next-action"><strong>下一步推进：</strong>{{ data.nextBestAction }}</p>
            <div class="copilot-drivers">
              <span v-for="d in data.scoreDrivers" :key="d" class="copilot-driver-chip">{{ d }}</span>
            </div>
          </div>
        </section>

        <!-- 2. 可直接复制的微信高情商跟进文案 -->
        <section class="copilot-card is-highlight">
          <header class="copilot-card__head">
            <h4>可直接发送的微信逼定/破冰文案</h4>
            <el-button type="primary" size="small" :icon="CopyDocument" @click="copyText(data.wechatFollowUpCopy, '微信跟进文案')">
              一键复制发微信
            </el-button>
          </header>
          <p class="copilot-wechat-box">{{ data.wechatFollowUpCopy }}</p>
        </section>

        <!-- 3. 客户真实抗性诊断 -->
        <section class="copilot-card">
          <header class="copilot-card__head">
            <h4>客户真实抗性诊断（基于跟进与拒单记录）</h4>
          </header>
          <div class="copilot-resistance-list">
            <div v-for="(r, idx) in data.buyerResistances" :key="idx" class="copilot-resistance-item">
              <el-tag :type="r.severity === 'HIGH' ? 'danger' : r.severity === 'MEDIUM' ? 'warning' : 'info'" size="small">
                {{ r.category }}
              </el-tag>
              <span>{{ r.signal }}</span>
            </div>
          </div>
        </section>

        <!-- 4. 销冠异议化解话术 -->
        <section class="copilot-card">
          <header class="copilot-card__head">
            <h4>3 条销冠异议化解话术</h4>
          </header>
          <div class="copilot-playbook-list">
            <article v-for="(p, idx) in data.objectionPlaybooks" :key="idx" class="copilot-playbook">
              <div class="copilot-playbook__top">
                <strong>抗性 {{ idx + 1 }}：{{ p.objection }}</strong>
                <el-button link type="primary" size="small" :icon="CopyDocument" @click="copyText(p.responseScript, '化解话术')">
                  复制话术
                </el-button>
              </div>
              <p class="copilot-playbook__script">{{ p.responseScript }}</p>
              <small class="copilot-playbook__goal">战术目标：{{ p.tacticalGoal }}</small>
            </article>
          </div>
        </section>

        <!-- 5. 主管 1 分钟陪访救单简报 -->
        <section class="copilot-card is-manager">
          <header class="copilot-card__head">
            <h4><el-icon><UserFilled /></el-icon> 主管 1 分钟陪访救单简报</h4>
            <el-button size="small" :icon="CopyDocument" @click="copyText(data.managerBrief.managerOpeningScript, '主管切入话术')">
              复制切入话术
            </el-button>
          </header>
          <p class="copilot-mgr-line"><strong>客户定性：</strong>{{ data.managerBrief.buyerProfile }}</p>
          <div class="copilot-mgr-blind">
            <strong>需主管现场核实的盲区：</strong>
            <ul>
              <li v-for="(b, i) in data.managerBrief.blindSpots" :key="i">{{ b }}</li>
            </ul>
          </div>
          <p class="copilot-mgr-opening">{{ data.managerBrief.managerOpeningScript }}</p>
          <p class="copilot-mgr-action"><strong>管理干预建议：</strong>{{ data.managerBrief.recommendedIntervention }}</p>
        </section>
      </template>
    </div>
  </el-drawer>
</template>

<style scoped>
.copilot-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding-right: 12px;
}

.copilot-head__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.copilot-spark {
  color: #2563eb;
}

.copilot-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 260px;
}

.copilot-hero {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px;
  border-radius: 14px;
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.08) 0%, rgba(14, 165, 233, 0.08) 100%);
  border: 1px solid rgba(37, 99, 235, 0.18);
}

.copilot-score-ring {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 88px;
  height: 88px;
  border-radius: 50%;
  background: linear-gradient(135deg, #2563eb, #0284c7);
  color: #ffffff;
  flex-shrink: 0;
  box-shadow: 0 10px 24px -8px rgba(37, 99, 235, 0.55);
}

.copilot-score-num {
  font-size: 24px;
  font-weight: 800;
  line-height: 1.1;
}

.copilot-score-cap {
  font-size: 10px;
  opacity: 0.88;
}

.copilot-hero__meta {
  flex: 1;
  min-width: 0;
}

.copilot-hero__tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.copilot-next-action {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--el-text-color-primary);
}

.copilot-drivers {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.copilot-driver-chip {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-regular);
}

.copilot-card {
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
}

.copilot-card.is-highlight {
  background: linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%);
  border-color: #bbf7d0;
}

.copilot-card.is-manager {
  background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%);
  border-color: #fde68a;
}

.copilot-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.copilot-card__head h4 {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.copilot-wechat-box {
  margin: 0;
  padding: 12px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px dashed #86efac;
  font-size: 13px;
  line-height: 1.65;
  color: #14532d;
}

.copilot-resistance-list,
.copilot-playbook-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.copilot-resistance-item {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.copilot-playbook {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--el-fill-color-light);
}

.copilot-playbook__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  margin-bottom: 6px;
}

.copilot-playbook__script {
  margin: 0 0 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-primary);
}

.copilot-playbook__goal {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.copilot-mgr-line,
.copilot-mgr-opening,
.copilot-mgr-action {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.55;
}

.copilot-mgr-blind {
  margin-bottom: 8px;
  font-size: 13px;
}

.copilot-mgr-blind ul {
  margin: 4px 0 0;
  padding-left: 18px;
}

.copilot-mgr-opening {
  padding: 10px 12px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid #fde68a;
  color: #78350f;
}
</style>
