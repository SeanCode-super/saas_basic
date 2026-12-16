<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { CopyDocument, MagicStick, Refresh } from "@element-plus/icons-vue";
import { generateReBuyerProposal, type ReAiProposalResult } from "@/api/modules/real-estate";

const props = defineProps<{
  modelValue: boolean;
  opportunityId?: number | null;
  opportunityTitle?: string;
}>();

const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const downPaymentPct = ref(20);
const loanYears = ref(30);
const annualRatePct = ref(3.2);
const loading = ref(false);
const result = ref<ReAiProposalResult | null>(null);

async function generate() {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    result.value = await generateReBuyerProposal(props.opportunityId, {
      downPaymentPct: downPaymentPct.value,
      loanYears: loanYears.value,
      annualRatePct: annualRatePct.value
    });
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "生成专属置业方案失败");
  } finally {
    loading.value = false;
  }
}

async function copyShareText() {
  if (!result.value?.wechatShareText) return;
  try {
    await navigator.clipboard.writeText(result.value.wechatShareText);
    ElMessage.success("已复制《专属置业方案》，可直接粘贴发送给客户微信");
  } catch {
    ElMessage.warning("请手动选中下方文案复制");
  }
}

watch(
  () => [props.modelValue, props.opportunityId] as const,
  ([open, id]) => {
    if (open && id) {
      void generate();
    }
  }
);
</script>

<template>
  <el-dialog v-model="visible" width="960px" top="5vh" destroy-on-close>
    <template #header>
      <div class="prop-head">
        <el-icon style="color: #2563eb"><MagicStick /></el-icon>
        <span>AI 专属置业对比方案一页纸 · {{ opportunityTitle || result?.opportunityTitle || "客户" }}</span>
      </div>
    </template>

    <div class="prop-controls">
      <label>
        <span>首付比例 (%)</span>
        <el-select v-model="downPaymentPct" size="small" style="width: 96px">
          <el-option :value="15" label="15%" />
          <el-option :value="20" label="20%" />
          <el-option :value="30" label="30%" />
          <el-option :value="40" label="40%" />
        </el-select>
      </label>
      <label>
        <span>按揭年限</span>
        <el-select v-model="loanYears" size="small" style="width: 96px">
          <el-option :value="20" label="20 年" />
          <el-option :value="25" label="25 年" />
          <el-option :value="30" label="30 年" />
        </el-select>
      </label>
      <label>
        <span>参考年利率 (%)</span>
        <el-input-number v-model="annualRatePct" :min="1.5" :max="6.5" :step="0.1" :precision="2" size="small" style="width: 110px" />
      </label>
      <el-button type="primary" size="small" :loading="loading" :icon="Refresh" @click="generate">重新测算方案</el-button>
      <el-button v-if="result" type="success" size="small" :icon="CopyDocument" @click="copyShareText">一键复制发微信</el-button>
    </div>

    <div v-loading="loading" class="prop-body">
      <template v-if="result">
        <section class="prop-banner">
          <h3>{{ result.headline }}</h3>
          <p>{{ result.executivePitch }}</p>
        </section>

        <el-table v-if="result.units.length" :data="result.units" size="small" border style="margin-top: 12px">
          <el-table-column prop="projectName" label="项目" min-width="110" />
          <el-table-column prop="unitLabel" label="房号" width="105" />
          <el-table-column prop="layoutText" label="户型" width="95" />
          <el-table-column prop="areaSqm" label="面积" width="80" />
          <el-table-column prop="totalPrice" label="总价" width="105" />
          <el-table-column prop="unitPricePerSqm" label="单价" width="105" />
          <el-table-column prop="downPaymentAmount" label="参考首付" width="105" />
          <el-table-column prop="monthlyPayment" label="参考月供" width="110" />
          <el-table-column prop="pros" label="核心亮点" min-width="160" />
        </el-table>
        <el-empty v-else description="当前暂无匹配在售房源，请先在楼栋销控表录入可售房源" />

        <section class="prop-share-box">
          <div class="prop-share-box__head">
            <strong>客户微信转发版（排版已优化）</strong>
            <el-button link type="primary" size="small" :icon="CopyDocument" @click="copyShareText">复制全文</el-button>
          </div>
          <pre>{{ result.wechatShareText }}</pre>
        </section>
      </template>
    </div>
  </el-dialog>
</template>

<style scoped>
.prop-head {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.prop-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--el-fill-color-light);
  margin-bottom: 14px;
}

.prop-controls label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.prop-body {
  min-height: 220px;
}

.prop-banner {
  padding: 14px 16px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.08), rgba(16, 185, 129, 0.08));
  border: 1px solid rgba(37, 99, 235, 0.2);
}

.prop-banner h3 {
  margin: 0 0 6px;
  font-size: 15px;
}

.prop-banner p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
}

.prop-share-box {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f0fdf4;
  border: 1px dashed #86efac;
}

.prop-share-box__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 13px;
  color: #166534;
}

.prop-share-box pre {
  margin: 0;
  white-space: pre-wrap;
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.65;
  color: #14532d;
}
</style>
