<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { useAuthStore } from "@/stores/modules/auth";
import {
  getAiAnalysisProfile,
  updateAiAnalysisProfile,
  type AiAnalysisProfileDto,
  type PlaybookEntry
} from "@/api/modules/real-estate-feed-ai";

const authStore = useAuthStore();
// 企业底层 AI 分析标准与统一话术库仅限总管理侧（governance）与平台超管维护，销售顾问与门店店长只读查阅
const isCompanyAdmin = computed(
  () =>
    authStore.hasPermission("biz_real_estate:governance") ||
    authStore.currentUser?.username === "admin"
);

const loading = ref(false);
const saving = ref(false);
const profile = ref<AiAnalysisProfileDto | null>(null);

const form = reactive({
  profileName: "",
  activeModelHint: "AUTO_PLATFORM_LLM",
  systemRolePrompt: "",
  sopWeights: { hook: 20, budget: 20, decisionChain: 20, objection: 20, closingInvite: 20 },
  companyPlaybook: [] as PlaybookEntry[],
  redlinesText: "",
  strictJsonSchemaEnabled: true
});

async function load() {
  loading.value = true;
  try {
    const p = await getAiAnalysisProfile();
    profile.value = p;
    form.profileName = p.profileName;
    form.activeModelHint = p.activeModelHint;
    form.systemRolePrompt = p.systemRolePrompt;
    form.sopWeights = { ...p.sopWeights };
    form.companyPlaybook = (p.companyPlaybook || []).map((x) => ({ ...x }));
    form.redlinesText = (p.forbiddenRedlines || []).join("\n");
    form.strictJsonSchemaEnabled = p.strictJsonSchemaEnabled;
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "读取企业 AI 分析标准失败");
  } finally {
    loading.value = false;
  }
}

function addPlaybookRow() {
  form.companyPlaybook.push({ scenario: "", championScript: "" });
}

function removePlaybookRow(idx: number) {
  form.companyPlaybook.splice(idx, 1);
}

async function save() {
  saving.value = true;
  try {
    const redlines = form.redlinesText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const saved = await updateAiAnalysisProfile({
      profileName: form.profileName,
      activeModelHint: form.activeModelHint,
      systemRolePrompt: form.systemRolePrompt,
      sopWeights: { ...form.sopWeights },
      companyPlaybook: form.companyPlaybook.filter((x) => x.scenario.trim() && x.championScript.trim()),
      forbiddenRedlines: redlines,
      strictJsonSchemaEnabled: form.strictJsonSchemaEnabled
    });
    profile.value = saved;
    ElMessage.success("多模型统一 AI 分析标准与底层话术库已保存！所有接入模型立即生效");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "保存失败");
  } finally {
    saving.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <div v-loading="loading" class="std-wrap">
    <el-alert
      type="info"
      show-icon
      :closable="false"
      style="margin-bottom: 12px"
      title="多模型一致性保障：无论后台接入 DeepSeek / 通义千问 / 豆包 / Gemini / GPT 哪种大模型，系统都会在每次调用前自动注入此处的「底层分析规范 + 企业自有销冠话术库 + 强制 JSON 输出契约」，彻底杜绝不同模型分析口径不一致或乱说违规话术！"
    />

    <el-row :gutter="14">
      <el-col :xs="24" :lg="14">
        <el-card shadow="never">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <strong>企业底层 AI 分析标准与销冠话术知识库</strong>
              <el-button v-if="isCompanyAdmin" type="primary" size="small" :loading="saving" @click="save">
                保存并应用到全部模型
              </el-button>
              <el-tag v-else size="small" type="info" effect="plain">当前角色只读（仅总管理侧/平台超管可修改）</el-tag>
            </div>
          </template>

          <el-form label-width="130px" size="small" :disabled="!isCompanyAdmin">
            <el-form-item label="规范版本名称">
              <el-input v-model="form.profileName" />
            </el-form-item>
            <el-form-item label="首选接入大模型">
              <el-select v-model="form.activeModelHint" style="width: 100%">
                <el-option label="自动路由平台已配置大模型（推荐）" value="AUTO_PLATFORM_LLM" />
                <el-option label="DeepSeek-V3 / R1（深度推理推荐）" value="deepseek" />
                <el-option label="阿里通义千问 Qwen-Max" value="qwen" />
                <el-option label="字节豆包 Doubao-Pro" value="doubao" />
                <el-option label="Google Gemini 2.5 Pro" value="gemini" />
                <el-option label="OpenAI GPT-4o" value="gpt" />
              </el-select>
            </el-form-item>
            <el-form-item label="强制统一输出契约">
              <el-switch
                v-model="form.strictJsonSchemaEnabled"
                active-text="开启严格 JSON Schema 校验 + 异常自动降级（确保任何模型输出 100% 结构化可渲染）"
              />
            </el-form-item>
            <el-form-item label="底层分析方法论">
              <el-input v-model="form.systemRolePrompt" type="textarea" :rows="4" />
            </el-form-item>
            <el-form-item label="顾问5维SOP权重">
              <div class="weights-grid">
                <label>开场钩子 <el-input-number v-model="form.sopWeights.hook" :min="0" :max="100" size="small" /></label>
                <label>预算首付 <el-input-number v-model="form.sopWeights.budget" :min="0" :max="100" size="small" /></label>
                <label>决策链 <el-input-number v-model="form.sopWeights.decisionChain" :min="0" :max="100" size="small" /></label>
                <label>抗性化解 <el-input-number v-model="form.sopWeights.objection" :min="0" :max="100" size="small" /></label>
                <label>邀约报备 <el-input-number v-model="form.sopWeights.closingInvite" :min="0" :max="100" size="small" /></label>
              </div>
            </el-form-item>
            <el-form-item label="企业底层话术库">
              <div style="width: 100%">
                <div v-for="(pb, idx) in form.companyPlaybook" :key="idx" class="pb-row">
                  <el-input v-model="pb.scenario" placeholder="适用抗性/场景（如：总价嫌贵）" style="width: 170px" />
                  <el-input v-model="pb.championScript" type="textarea" :rows="2" placeholder="本公司销冠标准回复话术" style="flex: 1" />
                  <el-button v-if="isCompanyAdmin" type="danger" link @click="removePlaybookRow(idx)">删</el-button>
                </div>
                <el-button v-if="isCompanyAdmin" size="small" plain @click="addPlaybookRow">+ 新增一条企业标准话术</el-button>
              </div>
            </el-form-item>
            <el-form-item label="绝对合规红线">
              <el-input v-model="form.redlinesText" type="textarea" :rows="3" placeholder="每行一条禁止 AI 或顾问触碰的红线" />
            </el-form-item>
          </el-form>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="10">
        <el-card shadow="never">
          <template #header>
            <strong>实时编译预览 · 注入所有大模型的统一 System Prompt</strong>
          </template>
          <pre class="prompt-preview">{{ profile?.compiledSystemPromptPreview }}</pre>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<style scoped>
.weights-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.weights-grid label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #475569;
}
.pb-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-bottom: 8px;
}
.prompt-preview {
  margin: 0;
  padding: 12px;
  background: #0f172a;
  color: #e2e8f0;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  max-height: 620px;
  overflow-y: auto;
}
</style>
