<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  addRePreference,
  getReOpportunityDetail,
  triggerReAutoRecommend,
  updateReOpportunity,
  type ReOpportunityDetail,
  type RePurchaseSituation
} from "@/api/modules/real-estate";
import { formatExactMoneyRange } from "@/utils/re-money";
import ReMoneyInput from "../../ReMoneyInput.vue";

const props = defineProps<{
  opportunityId: number;
  situation: RePurchaseSituation | null;
}>();

const emit = defineEmits<{
  (e: "updated"): void;
  (e: "goRecommend"): void;
  (e: "openCustomer", oppId: number): void;
}>();

const loading = ref(false);
const savingHard = ref(false);
const savingPref = ref(false);
const detail = ref<ReOpportunityDetail | null>(null);

const hardForm = reactive({
  title: "",
  budgetMin: undefined as number | undefined,
  budgetMax: undefined as number | undefined,
  stage: "NEW",
  nextAction: ""
});

const prefForm = reactive({
  proposerMemberId: undefined as number | undefined,
  category: "LAYOUT",
  requirementLevel: "REQUIRED" as "REQUIRED" | "PREFERRED" | "EXCLUDED",
  content: ""
});

const CATEGORY_OPTIONS = [
  { label: "户型 / 居室", value: "LAYOUT" },
  { label: "区域 / 板块", value: "LOCATION" },
  { label: "面积 / 楼层", value: "AREA_FLOOR" },
  { label: "学区 / 配套", value: "SCHOOL_FACILITY" },
  { label: "交付 / 装修", value: "DELIVERY_DECO" },
  { label: "通勤 / 车位", value: "COMMUTE_PARKING" }
];

async function loadDetail() {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    const res = await getReOpportunityDetail(props.opportunityId);
    detail.value = res;
    hardForm.title = res.title || "";
    hardForm.budgetMin = res.budgetMin;
    hardForm.budgetMax = res.budgetMax;
    hardForm.stage = res.stage || "NEW";
    hardForm.nextAction = res.nextAction || "";
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "读取客户购房需求失败");
  } finally {
    loading.value = false;
  }
}

async function saveHardCriteria() {
  if (!detail.value || !hardForm.title.trim()) {
    ElMessage.warning("请填写购房计划标题");
    return;
  }
  savingHard.value = true;
  try {
    await updateReOpportunity(detail.value.id, {
      title: hardForm.title.trim(),
      budgetMin: hardForm.budgetMin,
      budgetMax: hardForm.budgetMax,
      stage: hardForm.stage,
      nextAction: hardForm.nextAction.trim() || undefined,
      expectedVersion: detail.value.version
    });
    await triggerReAutoRecommend(detail.value.id, "NEEDS_UPDATED").catch(() => undefined);
    ElMessage.success("全家硬条件已保存，并已联动刷新推荐房源");
    await loadDetail();
    emit("updated");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "保存失败");
  } finally {
    savingHard.value = false;
  }
}

async function submitPreference() {
  if (!detail.value || !prefForm.content.trim()) {
    ElMessage.warning("请填写具体购房诉求（如：必须三房、南北通透、低楼层带电梯）");
    return;
  }
  savingPref.value = true;
  try {
    await addRePreference(detail.value.id, {
      proposerMemberId: prefForm.proposerMemberId,
      isJointRequirement: !prefForm.proposerMemberId,
      category: prefForm.category,
      requirementLevel: prefForm.requirementLevel,
      content: prefForm.content.trim()
    });
    prefForm.content = "";
    await triggerReAutoRecommend(detail.value.id, "PREF_ADDED").catch(() => undefined);
    ElMessage.success("成员诉求已入档并更新选房标准");
    await loadDetail();
    emit("updated");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "新增诉求失败");
  } finally {
    savingPref.value = false;
  }
}

function memberName(memberId?: number, proposerLabel?: string): string {
  if (proposerLabel) return proposerLabel;
  if (!memberId) return "全家共同";
  const m = detail.value?.familyMembers?.find((x) => x.id === memberId);
  return m ? `${m.salutation}${m.roles?.length ? `（${m.roles.join("/")}）` : ""}` : `成员 #${memberId}`;
}

watch(() => props.opportunityId, loadDetail, { immediate: true });
</script>

<template>
  <div v-loading="loading" class="re-needs-canvas">
    <el-row :gutter="14">
      <!-- 左侧：全家硬性红线编辑 -->
      <el-col :xs="24" :lg="11">
        <el-card shadow="never">
          <template #header>
            <div class="re-card-header">
              <strong>全家购房硬性红线（修改后自动联动重算）</strong>
              <el-button size="small" link type="primary" @click="emit('openCustomer', opportunityId)">
                查看完整客户档案 →
              </el-button>
            </div>
          </template>
          <el-form label-position="top" size="small">
            <el-form-item label="购房计划标题" required>
              <el-input v-model="hardForm.title" placeholder="如：城南三房改善" />
            </el-form-item>
            <el-row :gutter="10">
              <el-col :span="12">
                <el-form-item label="预算下限（元）">
                  <ReMoneyInput v-model="hardForm.budgetMin" placeholder="如 2000000" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="预算上限（元）">
                  <ReMoneyInput v-model="hardForm.budgetMax" placeholder="如 2800000" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="当前预算摘要">
              <el-tag type="primary" effect="plain">{{ formatExactMoneyRange(hardForm.budgetMin, hardForm.budgetMax) }}</el-tag>
            </el-form-item>
            <el-form-item label="下一步跟进/核实计划">
              <el-input v-model="hardForm.nextAction" placeholder="如：周末带父母复看1203采光" />
            </el-form-item>
            <div class="re-needs-actions">
              <el-button type="primary" :loading="savingHard" @click="saveHardCriteria">保存硬条件并重算推荐</el-button>
              <el-button type="success" plain @click="emit('goRecommend')">按当前需求看 AI 好房 →</el-button>
            </div>
          </el-form>
        </el-card>

        <!-- 家庭分歧与待补问提示 -->
        <el-card v-if="situation" shadow="never" style="margin-top: 12px">
          <template #header><strong>家庭内部冲突与待补问清单</strong></template>
          <div v-if="situation.statementConflicts?.length" style="margin-bottom: 10px">
            <el-alert
              v-for="(c, idx) in situation.statementConflicts"
              :key="idx"
              type="warning"
              :closable="false"
              :title="`分歧：${c.topic || '成员意见不一致'}`"
              :description="`原表述：${c.priorStatement} → 最新：${c.latestStatement}（${c.dateLabel}）`"
              style="margin-bottom: 6px"
            />
          </div>
          <div v-if="situation.nextVerificationItems?.length">
            <div class="re-sub-title">下次沟通建议补问：</div>
            <div class="re-tag-list">
              <el-tag v-for="q in situation.nextVerificationItems" :key="q" type="warning" effect="plain">{{ q }}</el-tag>
            </div>
          </div>
          <el-empty v-else-if="!situation.statementConflicts?.length" :image-size="48" description="当前家庭需求暂无明显冲突" />
        </el-card>
      </el-col>

      <!-- 右侧：家庭成员诉求矩阵 -->
      <el-col :xs="24" :lg="13">
        <el-card shadow="never">
          <template #header>
            <div class="re-card-header">
              <strong>家庭成员诉求与软/硬偏好（{{ detail?.preferences?.length || 0 }} 条）</strong>
              <span class="re-muted">支持指定到具体家庭成员或全家共同</span>
            </div>
          </template>

          <el-form inline size="small" class="re-pref-bar">
            <el-form-item>
              <el-select v-model="prefForm.proposerMemberId" clearable placeholder="全家共同" style="width: 125px">
                <el-option v-for="m in detail?.familyMembers || []" :key="m.id" :label="`${m.salutation}${m.roles?.length ? `(${m.roles.join('/')})` : ''}`" :value="m.id" />
              </el-select>
            </el-form-item>
            <el-form-item>
              <el-select v-model="prefForm.category" style="width: 115px">
                <el-option v-for="c in CATEGORY_OPTIONS" :key="c.value" :label="c.label" :value="c.value" />
              </el-select>
            </el-form-item>
            <el-form-item>
              <el-select v-model="prefForm.requirementLevel" style="width: 100px">
                <el-option label="硬性必需" value="REQUIRED" />
                <el-option label="优先偏好" value="PREFERRED" />
                <el-option label="明确排除" value="EXCLUDED" />
              </el-select>
            </el-form-item>
            <el-form-item style="flex: 1; min-width: 180px">
              <el-input v-model="prefForm.content" placeholder="如：必须三房、南北通透、低楼层带电梯" @keyup.enter="submitPreference" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" :loading="savingPref" @click="submitPreference">添加诉求</el-button>
            </el-form-item>
          </el-form>

          <el-table :data="detail?.preferences || []" size="small" border>
            <el-table-column label="提出人" width="130">
              <template #default="{ row }">{{ memberName(row.proposerMemberId, row.proposerLabel) }}</template>
            </el-table-column>
            <el-table-column label="强度" width="95">
              <template #default="{ row }">
                <el-tag size="small" :type="row.requirementLevel === 'REQUIRED' ? 'danger' : row.requirementLevel === 'EXCLUDED' ? 'warning' : 'info'">
                  {{ row.requirementLevel === "REQUIRED" ? "硬性必需" : row.requirementLevel === "EXCLUDED" ? "明确排除" : "优先偏好" }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="category" label="维度" width="105" />
            <el-table-column prop="content" label="诉求内容" min-width="200" />
          </el-table>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<style scoped>
.re-card-header,
.re-needs-actions,
.re-pref-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-pref-bar {
  margin-bottom: 10px;
}

.re-sub-title {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 6px;
}

.re-tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.re-muted {
  color: #64748b;
  font-size: 12px;
}
</style>
