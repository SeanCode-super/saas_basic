<script setup lang="ts">
import { ref } from "vue";
import { ElMessage } from "element-plus";
import { extractReLeadFromChat, type ReAiLeadExtractResult } from "@/api/modules/real-estate";

defineProps<{
  modelValue: boolean;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "apply", result: ReAiLeadExtractResult): void;
}>();

const rawText = ref("");
const loading = ref(false);
const result = ref<ReAiLeadExtractResult | null>(null);

const SAMPLES = [
  {
    label: "示例1：微信改善客",
    text: "抖音转微信客户张总 13810286688，预算1100-1300万想看海淀四居（140-165平），爱人和母亲同住，母亲腿脚不便倾向中低楼层，担心临街噪音，目前老房子在卖，约了这周六上午实地看寰宇未来。"
  },
  {
    label: "示例2：小红书学区客",
    text: "小红书咨询李女士 13911668899，孩子后年幼升小看重学区，总价预算850万左右三居，组合贷付款，对比朝阳和海淀新盘，周末下午有空带老公一起看房。"
  }
];

async function runExtract() {
  if (!rawText.value.trim()) {
    ElMessage.warning("请先粘贴微信/抖音聊天内容或语音转写文字");
    return;
  }
  loading.value = true;
  try {
    result.value = await extractReLeadFromChat({ rawText: rawText.value.trim() });
    ElMessage.success("AI 已完成客户画像拆解与在售楼盘匹配");
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "AI 解析失败");
  } finally {
    loading.value = false;
  }
}

function copyScript() {
  if (!result.value?.icebreakerScript) return;
  void navigator.clipboard?.writeText(result.value.icebreakerScript);
  ElMessage.success("高转化破冰微信话术已复制");
}

function applyToForm() {
  if (!result.value) return;
  emit("apply", result.value);
  emit("update:modelValue", false);
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="✨ AI 微信/抖音聊天一键识客建档"
    width="640px"
    align-center
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="ai-ext-head">
      <span>直接粘贴微信聊天记录、抖音私信或带看语音口述，AI 1 秒提取预算、户型、同住人、抗性并自动匹配在售新盘。</span>
      <div class="ai-ext-samples">
        <el-button
          v-for="s in SAMPLES"
          :key="s.label"
          size="small"
          plain
          @click="rawText = s.text; runExtract()"
        >
          {{ s.label }}
        </el-button>
      </div>
    </div>

    <el-input
      v-model="rawText"
      type="textarea"
      :rows="4"
      placeholder="粘贴聊天原文，例如：刚加微信的王先生 138xxxx，预算900-1100万看海淀三居或四居，父母同住关注采光，周六想看中海新盘…"
    />

    <div style="margin-top: 10px; display: flex; justify-content: flex-end;">
      <el-button type="primary" :loading="loading" @click="runExtract">
        AI 立即提取画像与匹配楼盘
      </el-button>
    </div>

    <div v-if="result" class="ai-ext-result">
      <div class="ai-ext-tags">
        <el-tag v-for="t in result.extractedTags" :key="t" size="small" effect="light" type="primary">{{ t }}</el-tag>
        <el-tag size="small" type="warning">意向 {{ result.intentLevel }} 星</el-tag>
      </div>

      <div class="ai-ext-grid">
        <div><span class="k">客户称呼：</span><strong>{{ result.customerSalutation }}</strong></div>
        <div><span class="k">联系电话：</span><strong>{{ result.customerMobile || "待补录" }}</strong></div>
        <div>
          <span class="k">识别预算：</span>
          <strong>
            {{ result.budgetMin ? Math.round(result.budgetMin / 10000) : "-" }} ~
            {{ result.budgetMax ? Math.round(result.budgetMax / 10000) + " 万" : "面议" }}
          </strong>
        </div>
        <div><span class="k">户型面积：</span><strong>{{ result.bedrooms || "不限" }} {{ result.minArea ? `(${result.minArea}-${result.maxArea}㎡)` : "" }}</strong></div>
        <div style="grid-column: span 2;"><span class="k">建议标题：</span><strong>{{ result.suggestedTitle }}</strong></div>
        <div v-if="result.matchedProjects.length" style="grid-column: span 2;">
          <span class="k">命中在售盘：</span>
          <el-tag
            v-for="p in result.matchedProjects"
            :key="p.projectId"
            size="small"
            type="success"
            style="margin-right: 6px;"
          >
            {{ p.projectName }}
          </el-tag>
        </div>
        <div v-if="result.blockersText" style="grid-column: span 2;">
          <span class="k">抗性顾虑：</span><span style="color: #dc2626;">{{ result.blockersText }}</span>
        </div>
      </div>

      <div class="ai-ext-script">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <strong>💬 AI 首联高转化邀约微信话术</strong>
          <el-button size="small" link type="primary" @click="copyScript">一键复制发微信</el-button>
        </div>
        <p>{{ result.icebreakerScript }}</p>
      </div>
    </div>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">关闭</el-button>
      <el-button type="primary" :disabled="!result" @click="applyToForm">
        一键回填到登记表单
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.ai-ext-head {
  font-size: 13px;
  color: #475569;
  margin-bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ai-ext-samples {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.ai-ext-result {
  margin-top: 14px;
  padding: 14px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #dbeafe;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ai-ext-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.ai-ext-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px 14px;
  font-size: 13px;
  color: #1e293b;
}
.ai-ext-grid .k {
  color: #64748b;
}
.ai-ext-script {
  background: #eff6ff;
  border: 1px dashed #93c5fd;
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 13px;
}
.ai-ext-script p {
  margin: 0;
  color: #1e3a8a;
  line-height: 1.6;
}
</style>
