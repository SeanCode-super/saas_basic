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
        <!-- Hero Banner (Luxury Gallery Craft) -->
        <header class="pfp-hero re-craft-enter">
          <div class="pfp-hero-top">
            <span class="pfp-badge">
              <Home :size="13" class="re-lucide-icon" />
              {{ plan.layoutCode }} 臻选户型品鉴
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

          <!-- Embedded Floating Glass Metrics Strip -->
          <div class="pfp-specs">
            <div><span>居室结构</span><strong>{{ plan.roomStructure }}</strong></div>
            <div><span>参考建面</span><strong class="re-tabular">{{ plan.areaSqm ? `${springArea}㎡` : "-" }}</strong></div>
            <div><span>采光朝向</span><strong>{{ plan.orientation || "南北通透" }}</strong></div>
            <div><span>参考得房率</span><strong class="re-tabular">{{ plan.efficiencyRate ? `${springEfficiency}%` : "-" }}</strong></div>
          </div>
        </header>

        <!-- High-Res Floor Plan Gallery Card -->
        <section class="pfp-card re-craft-enter re-craft-delay-1">
          <div class="pfp-img-box" @click="zoomOpen = true">
            <img :src="plan.imageUrl || '/floor-plans/layout-3r2h2b.svg'" :alt="plan.layoutName" class="pfp-img" />
            <span class="pfp-zoom-tip">
              <Maximize2 :size="13" class="re-lucide-icon" />
              高清全屏品鉴细节
            </span>
          </div>

          <div v-if="plan.highlights?.length" class="pfp-tags">
            <span v-for="t in plan.highlights" :key="t" class="pfp-tag">
              <CheckCircle2 :size="12" class="re-lucide-icon" />
              {{ t }}
            </span>
          </div>

          <div v-if="plan.aiPitchScript" class="pfp-pitch">
            <h3>
              <Sparkles :size="14" class="re-lucide-icon" style="color: #1677ff" />
              专业顾问 · 户型核心价值解读
            </h3>
            <p>{{ plan.aiPitchScript }}</p>
          </div>
        </section>

        <!-- Advisor & Direct Viewing Booking Form -->
        <section class="pfp-card pfp-booking re-craft-enter re-craft-delay-2">
          <div class="pfp-advisor-row">
            <div class="pfp-avatar">{{ (plan.advisorName || "顾").slice(0, 1) }}</div>
            <div style="flex: 1">
              <div class="pfp-advisor-name">
                <strong>{{ plan.advisorName }}</strong>
                <span class="pfp-verified-pill">实名专属顾问</span>
              </div>
              <p>免费专车接送看房 · 获取本户型精准一房一价与首付月供测算</p>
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
  background-color: #f1f4f9;
  background-image:
    radial-gradient(760px 300px at 50% -60px, rgba(22, 119, 255, 0.14), transparent 72%),
    radial-gradient(rgba(148, 163, 184, 0.22) 1px, transparent 1px);
  background-size: 100% 100%, 20px 20px;
  padding: 24px 14px 48px;
}

.pfp-container {
  max-width: 740px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.pfp-hero {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(420px 200px at 94% 6%, rgba(251, 191, 36, 0.18), transparent 68%),
    radial-gradient(480px 220px at 8% 100%, rgba(56, 189, 248, 0.18), transparent 68%),
    linear-gradient(145deg, #0b1220 0%, #132544 55%, #1d3a68 100%);
  color: #ffffff;
  border-radius: 18px;
  padding: 24px 22px 20px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 20px 44px -18px rgba(15, 23, 42, 0.55);
}

.pfp-hero::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, rgba(251, 191, 36, 0.8), rgba(147, 197, 253, 0.7), rgba(56, 189, 248, 0.4));
}

.pfp-hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.pfp-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.18);
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 11px;
  border-radius: 99px;
}

.pfp-stock {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(16, 185, 129, 0.22);
  border: 1px solid rgba(110, 231, 183, 0.35);
  color: #d1fae5;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 11px;
  border-radius: 99px;
}

.pfp-hero h1 {
  margin: 0;
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #ffffff !important;
}

.pfp-sub {
  margin: 6px 0 0;
  font-size: 14px;
  color: #cbd5e1;
}

.pfp-price-row {
  margin-top: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.pfp-price {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border-radius: 10px;
  background: rgba(251, 191, 36, 0.14);
  border: 1px solid rgba(253, 230, 138, 0.32);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: #fde68a;
}

.pfp-addr {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: #cbd5e1;
}

.pfp-card {
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid rgba(203, 213, 225, 0.72);
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 10px 28px -16px rgba(15, 23, 42, 0.16);
}

.pfp-img-box {
  position: relative;
  background-color: #f8fafc;
  background-image: radial-gradient(rgba(148, 163, 184, 0.35) 1px, transparent 1px);
  background-size: 16px 16px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 18px 14px 42px;
  text-align: center;
  cursor: zoom-in;
  transition: border-color 180ms ease, box-shadow 180ms ease;
}

.pfp-img-box:hover {
  border-color: rgba(22, 119, 255, 0.42);
  box-shadow: 0 12px 24px -14px rgba(15, 23, 42, 0.18);
}

.pfp-img {
  max-width: 100%;
  max-height: 360px;
  object-fit: contain;
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pfp-img-box:hover .pfp-img {
  transform: scale(1.02);
}

.pfp-zoom-tip {
  position: absolute;
  right: 12px;
  bottom: 10px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 11px;
  border-radius: 99px;
  background: rgba(15, 23, 42, 0.78);
  color: #f8fafc;
  font-size: 11.5px;
  font-weight: 500;
  backdrop-filter: blur(8px);
}

.pfp-specs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  margin-top: 18px;
}

@media (max-width: 560px) {
  .pfp-specs {
    grid-template-columns: repeat(2, 1fr);
  }
}

.pfp-specs > div {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  backdrop-filter: blur(8px);
}

.pfp-specs span {
  font-size: 11px;
  color: #94a3b8;
}

.pfp-specs strong {
  font-size: 15px;
  font-weight: 700;
  color: #ffffff;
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
  font-weight: 600;
  color: #1e40af;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  padding: 4px 11px;
  border-radius: 99px;
}

.pfp-pitch {
  margin-top: 16px;
  padding: 14px 16px;
  background: linear-gradient(135deg, #f8fbff 0%, #f8fafc 100%);
  border-radius: 12px;
  border: 1px solid #dbeafe;
  border-left: 3px solid #1677ff;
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
  color: #334155;
  line-height: 1.7;
}

.pfp-booking {
  position: relative;
  overflow: hidden;
}

.pfp-booking::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(90deg, #1677ff, #0ea5e9, #6366f1);
}

.pfp-advisor-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 1px solid #f1f5f9;
}

.pfp-advisor-name {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pfp-verified-pill {
  font-size: 11px;
  font-weight: 600;
  color: #047857;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  padding: 1px 8px;
  border-radius: 99px;
}

.pfp-avatar {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  background: linear-gradient(135deg, #1677ff 0%, #4f46e5 100%);
  color: #ffffff;
  font-size: 18px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 6px 14px -4px rgba(22, 119, 255, 0.42);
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
