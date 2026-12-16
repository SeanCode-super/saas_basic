<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import { Calendar, CheckCircle2, Home, MapPin, Maximize2, Sparkles } from "@lucide/vue";
import { useSpringNumber } from "@/composables/useSpringNumber";
import ReMicroMotionBadge from "@/components/real_estate/ReMicroMotionBadge.vue";
import {
  getPublicFloorPlan,
  submitPublicFloorPlanInquiry,
  type PublicFloorPlanInquiryResult,
  type PublicFloorPlanView
} from "@/api/modules/real-estate-commercial";

const route = useRoute();
const floorPlanId = computed(() => Number(route.params.floorPlanId || 0));
const advisorParam = computed(() => {
  const raw = Number(route.query.advisor || 0);
  return Number.isFinite(raw) && raw > 0 ? raw : undefined;
});

const loading = ref(true);
const errorMsg = ref("");
const plan = ref<PublicFloorPlanView | null>(null);
const zoomOpen = ref(false);

const springStock = useSpringNumber(() => plan.value?.availableUnitCount ?? 0, { precision: 0 });
const springArea = useSpringNumber(() => plan.value?.areaSqm ?? 0, { precision: 1 });
const springEfficiency = useSpringNumber(() => plan.value?.efficiencyRate ?? 0, { precision: 1 });

const submitting = ref(false);
const submittedResult = ref<PublicFloorPlanInquiryResult | null>(null);
const form = reactive({
  customerName: "",
  mobile: "",
  visitDate: "",
  remark: ""
});

function formatWanRange(min?: number, max?: number) {
  if (!min && !max) return "一房一价";
  const f = (v: number) => (v >= 10000 ? `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万` : `${v}元`);
  if (min && max && Math.abs(min - max) > 1000) return `约 ${f(min)} - ${f(max)}`;
  return `约 ${f(min || max || 0)}`;
}

async function load() {
  if (!floorPlanId.value) {
    errorMsg.value = "户型链接参数无效";
    loading.value = false;
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  try {
    plan.value = await getPublicFloorPlan(floorPlanId.value, advisorParam.value);
  } catch (e: any) {
    errorMsg.value = e?.response?.data?.message || e?.message || "该户型页面暂不可访问";
  } finally {
    loading.value = false;
  }
}

async function submitInquiry() {
  if (!plan.value) return;
  if (!form.customerName.trim()) {
    ElMessage.warning("请填写您的称呼（如：张先生）");
    return;
  }
  if (!/^1[3-9]\d{9}$/.test(form.mobile.trim())) {
    ElMessage.warning("请填写正确的 11 位手机号码");
    return;
  }
  submitting.value = true;
  try {
    submittedResult.value = await submitPublicFloorPlanInquiry(plan.value.id, {
      customerName: form.customerName.trim(),
      mobile: form.mobile.trim(),
      visitDate: form.visitDate || undefined,
      remark: form.remark.trim() || undefined,
      advisorUserId: plan.value.advisorUserId || advisorParam.value
    });
    ElMessage.success("预约提交成功！");
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "预约提交失败，请重试");
  } finally {
    submitting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <main class="pfp-shell" v-loading="loading">
    <div class="pfp-container">
      <el-alert v-if="errorMsg" :title="errorMsg" type="error" :closable="false" />

      <template v-else-if="plan">
        <!-- Hero Banner -->
        <header class="pfp-hero re-craft-enter">
          <div class="pfp-hero-top">
            <span class="pfp-badge">
              <Home :size="13" class="re-lucide-icon" />
              {{ plan.layoutCode }} 精选户型
            </span>
            <span class="pfp-stock re-tabular" v-if="plan.availableUnitCount > 0">
              <ReMicroMotionBadge variant="live-dot" />
              当前在售 {{ springStock }} 套
            </span>
          </div>
          <h1>{{ plan.projectName }}</h1>
          <p class="pfp-sub">{{ plan.layoutName }} · {{ [plan.city, plan.district].filter(Boolean).join(" / ") }}</p>
          <div class="pfp-price-row">
            <span class="pfp-price re-tabular">{{ formatWanRange(plan.priceMin, plan.priceMax) }}</span>
            <span class="pfp-addr" v-if="plan.address">
              <MapPin :size="13" class="re-lucide-icon" />
              {{ plan.address }}
            </span>
          </div>
        </header>

        <!-- High-Res Floor Plan Card -->
        <section class="pfp-card re-craft-enter re-craft-delay-1">
          <div class="pfp-img-box" @click="zoomOpen = true">
            <img :src="plan.imageUrl || '/floor-plans/layout-3r2h2b.svg'" :alt="plan.layoutName" class="pfp-img" />
            <span class="pfp-zoom-tip">
              <Maximize2 :size="13" class="re-lucide-icon" />
              点击高清放大查看细节
            </span>
          </div>

          <div class="pfp-specs">
            <div><span>居室结构</span><strong>{{ plan.roomStructure }}</strong></div>
            <div><span>参考建面</span><strong class="re-tabular">{{ plan.areaSqm ? `${springArea}㎡` : "-" }}</strong></div>
            <div><span>采光朝向</span><strong>{{ plan.orientation || "南北通透" }}</strong></div>
            <div><span>参考得房率</span><strong class="re-tabular">{{ plan.efficiencyRate ? `${springEfficiency}%` : "-" }}</strong></div>
          </div>

          <div v-if="plan.highlights?.length" class="pfp-tags">
            <span v-for="t in plan.highlights" :key="t" class="pfp-tag">
              <CheckCircle2 :size="12" class="re-lucide-icon" />
              {{ t }}
            </span>
          </div>

          <div v-if="plan.aiPitchScript" class="pfp-pitch">
            <h3>
              <Sparkles :size="14" class="re-lucide-icon" style="color: #2563eb" />
              户型核心亮点解读
            </h3>
            <p>{{ plan.aiPitchScript }}</p>
          </div>
        </section>

        <!-- Advisor & Direct Viewing Booking Form -->
        <section class="pfp-card pfp-booking re-craft-enter re-craft-delay-2">
          <div class="pfp-advisor-row">
            <div class="pfp-avatar">{{ (plan.advisorName || "顾").slice(0, 1) }}</div>
            <div>
              <strong>{{ plan.advisorName }} · 专属置业顾问</strong>
              <p>预约免费专车接送看房 · 获取本户型精准一房一价与首付月供测算</p>
            </div>
          </div>

          <el-result
            v-if="submittedResult"
            icon="success"
            title="预约已收到"
            :sub-title="submittedResult.message"
          />

          <el-form v-else label-position="top" size="default" style="margin-top: 14px">
            <el-row :gutter="12">
              <el-col :xs="24" :sm="12">
                <el-form-item label="您的称呼" required>
                  <el-input v-model="form.customerName" placeholder="如：林先生 / 陈女士" maxlength="32" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item label="联系电话（用于发送一房一价）" required>
                  <el-input v-model="form.mobile" placeholder="请输入 11 位手机号" maxlength="11" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-row :gutter="12">
              <el-col :xs="24" :sm="12">
                <el-form-item label="期望看房日期（选填）">
                  <el-date-picker
                    v-model="form.visitDate"
                    type="date"
                    value-format="YYYY-MM-DD"
                    placeholder="选择看房日期"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item label="重点关注问题（选填）">
                  <el-input v-model="form.remark" placeholder="如：想看低楼层/了解首付20%月供" maxlength="120" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-button type="primary" size="large" style="width: 100%" :loading="submitting" @click="submitInquiry">
              <Calendar :size="15" class="re-lucide-icon" style="margin-right: 6px" />
              预约看房并获取精准一房一价
            </el-button>
          </el-form>
        </section>

        <footer class="pfp-disclaimer">{{ plan.disclaimerText }}</footer>
      </template>
    </div>

    <el-dialog v-model="zoomOpen" :title="plan ? `${plan.projectName} · ${plan.layoutName}` : '高清户型图'" width="92%" align-center>
      <div style="text-align: center; background: #f8fafc; padding: 12px; border-radius: 10px">
        <img v-if="plan?.imageUrl" :src="plan.imageUrl" :alt="plan.layoutName" style="max-width: 100%; max-height: 75vh; object-fit: contain" />
      </div>
    </el-dialog>
  </main>
</template>

<style scoped>
.pfp-shell {
  min-height: 100vh;
  background: #f4f6f9;
  padding: 20px 14px 40px;
}

.pfp-container {
  max-width: 720px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.pfp-hero {
  background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%);
  color: #ffffff;
  border-radius: 16px;
  padding: 22px 20px;
}

.pfp-hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.pfp-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: rgba(147, 197, 253, 0.2);
  color: #bfdbfe;
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 99px;
}

.pfp-stock {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(22, 163, 74, 0.25);
  color: #bbf7d0;
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 99px;
}

.pfp-hero h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  color: #ffffff !important;
}

.pfp-sub {
  margin: 6px 0 0;
  font-size: 14px;
  color: #cbd5e1;
}

.pfp-price-row {
  margin-top: 14px;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.pfp-price {
  font-size: 22px;
  font-weight: 700;
  color: #fde68a;
}

.pfp-addr {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #94a3b8;
}

.pfp-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  padding: 18px;
}

.pfp-img-box {
  position: relative;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px;
  text-align: center;
  cursor: zoom-in;
}

.pfp-img {
  max-width: 100%;
  max-height: 360px;
  object-fit: contain;
}

.pfp-zoom-tip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 6px;
  font-size: 12px;
  color: #64748b;
}

.pfp-specs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  margin-top: 14px;
}

@media (max-width: 560px) {
  .pfp-specs {
    grid-template-columns: repeat(2, 1fr);
  }
}

.pfp-specs > div {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pfp-specs span {
  font-size: 11.5px;
  color: #64748b;
}

.pfp-specs strong {
  font-size: 14px;
  color: #0f172a;
}

.pfp-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.pfp-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #1d4ed8;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  padding: 3px 10px;
  border-radius: 99px;
}

.pfp-pitch {
  margin-top: 16px;
  padding: 12px 14px;
  background: #f8fafc;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
}

.pfp-pitch h3 {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 6px;
  font-size: 14px;
  color: #0f172a;
}

.pfp-pitch p {
  margin: 0;
  font-size: 13px;
  color: #475569;
  line-height: 1.65;
}

.pfp-advisor-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f1f5f9;
}

.pfp-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: #2563eb;
  color: #ffffff;
  font-size: 18px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.pfp-advisor-row strong {
  font-size: 15px;
  color: #0f172a;
}

.pfp-advisor-row p {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: #64748b;
}

.pfp-disclaimer {
  font-size: 11.5px;
  color: #94a3b8;
  text-align: center;
  line-height: 1.5;
}
</style>
