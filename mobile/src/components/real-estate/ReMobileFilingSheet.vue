<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import AppModal from "../ui/AppModal.vue";
import {
  apiCreateReOpportunityFiling,
  apiListReOpportunityFilings,
  apiListReProjects,
  apiMarkReFilingVisited,
  apiRenewReFiling,
  type ReMobileFilingRecord
} from "../../api/real-estate";

const props = defineProps<{
  visible: boolean;
  opportunityId?: number;
  customerName?: string;
  customerPhoneMasked?: string;
  advisorName?: string;
}>();

const emit = defineEmits<{
  (e: "update:visible", v: boolean): void;
  (e: "updated"): void;
}>();

const loading = ref(false);
const saving = ref(false);
const filings = ref<ReMobileFilingRecord[]>([]);
const projects = ref<any[]>([]);
const projectQuery = ref("");

const form = reactive({
  projectId: 0,
  visitPreset: "TOMORROW_AM" as "TODAY_PM" | "TOMORROW_AM" | "WEEKEND",
  protectionDays: 15,
  remark: ""
});

const filteredProjects = computed(() => {
  const kw = projectQuery.value.trim().toLowerCase();
  if (!kw) return projects.value;
  return projects.value.filter((p) =>
    `${p.projectName || ""} ${p.city || ""} ${p.district || ""}`.toLowerCase().includes(kw)
  );
});

const selectedProject = computed(() =>
  projects.value.find((p) => Number(p.id) === Number(form.projectId)) || null
);

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function computeExpectedVisitDate() {
  const now = new Date();
  const d = new Date(now);
  if (form.visitPreset === "TODAY_PM") {
    d.setHours(Math.max(now.getHours() + 2, 15), 0, 0, 0);
  } else if (form.visitPreset === "TOMORROW_AM") {
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
  } else {
    const day = d.getDay();
    const offset = day === 6 ? 7 : (6 - day + 7) % 7 || 6;
    d.setDate(d.getDate() + offset);
    d.setHours(10, 0, 0, 0);
  }
  return d;
}

function formatIso(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

function formatDisplay(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const previewText = computed(() => {
  const p = selectedProject.value;
  if (!p) return "请先选择要报备的在售楼盘";
  const visitDt = computeExpectedVisitDate();
  const exp = new Date(Date.now() + form.protectionDays * 86400 * 1000);
  const expDate = `${exp.getFullYear()}-${pad(exp.getMonth() + 1)}-${pad(exp.getDate())}`;
  const lines = [
    `【新房报备】${p.projectName}`,
    `客户称呼：${props.customerName || "意向客户"}`,
    `客户电话：${props.customerPhoneMasked || "到访现场补录"}`,
    `预计到访：${formatDisplay(visitDt)}`,
    `渠道顾问：${props.advisorName || "-"}`,
    p.filingContactName || p.filingContactPhone
      ? `报备对接：${p.filingContactName || "-"}${p.filingContactPhone ? `（${p.filingContactPhone}）` : ""}`
      : "",
    `保护周期：${form.protectionDays}天（至 ${expDate}）`,
    form.remark.trim() ? `备注说明：${form.remark.trim()}` : ""
  ];
  return lines.filter(Boolean).join("\n");
});

async function loadAll() {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    const [fl, ps] = await Promise.all([
      apiListReOpportunityFilings(props.opportunityId),
      projects.value.length ? Promise.resolve(projects.value) : apiListReProjects({ size: 50 })
    ]);
    filings.value = Array.isArray(fl) ? fl : [];
    const list = Array.isArray(ps) ? ps : [];
    // Prioritize Beijing projects first
    projects.value = [...list].sort((a, b) => {
      const ab = String(a.city || "").includes("北京") ? 0 : 1;
      const bb = String(b.city || "").includes("北京") ? 0 : 1;
      return ab - bb;
    });
    if (!form.projectId && projects.value.length) {
      form.projectId = Number(projects.value[0].id);
    }
  } catch (err: any) {
    uni.showToast({ title: err?.message || "加载报备记录失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.visible,
  (open) => {
    if (open) void loadAll();
  }
);

function copyText(text: string, msg = "报备单已复制，可直接发微信") {
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: msg, icon: "success" })
  });
}

async function submitFiling() {
  if (!props.opportunityId || !form.projectId) {
    uni.showToast({ title: "请先选择报备楼盘", icon: "none" });
    return;
  }
  saving.value = true;
  try {
    const created = await apiCreateReOpportunityFiling(props.opportunityId, {
      projectId: form.projectId,
      expectedVisitAt: formatIso(computeExpectedVisitDate()),
      protectionDays: form.protectionDays,
      remark: form.remark.trim() || undefined
    });
    form.remark = "";
    await loadAll();
    emit("updated");
    copyText(created.filingText || previewText.value, "报备成功，文案已复制发微信");
  } catch (err: any) {
    uni.showToast({ title: err?.message || "报备保存失败", icon: "none" });
  } finally {
    saving.value = false;
  }
}

async function renewItem(item: ReMobileFilingRecord) {
  try {
    const updated = await apiRenewReFiling(item.id, item.protectionDays || 15);
    await loadAll();
    emit("updated");
    copyText(updated.filingText, `已续报备 ${updated.protectionDays} 天并复制文案`);
  } catch (err: any) {
    uni.showToast({ title: err?.message || "续报备失败", icon: "none" });
  }
}

async function markVisitedItem(item: ReMobileFilingRecord) {
  try {
    await apiMarkReFilingVisited(item.id);
    await loadAll();
    emit("updated");
    uni.showToast({ title: "已标记到访确客", icon: "success" });
  } catch (err: any) {
    uni.showToast({ title: err?.message || "状态更新失败", icon: "none" });
  }
}
</script>

<template>
  <AppModal
    :visible="visible"
    title="楼盘报备与保护期"
    confirm-text="保存报备并复制"
    cancel-text="关闭"
    :loading="saving"
    @update:visible="emit('update:visible', $event)"
    @confirm="submitFiling"
  >
    <!-- 已报备保护期倒计时列表 -->
    <view v-if="filings.length" class="fl-existing">
      <text class="fl-sec-title">已报备楼盘（{{ filings.length }}）</text>
      <view v-for="item in filings" :key="item.id" class="fl-card">
        <view class="fl-card-top">
          <text class="fl-proj-name">{{ item.projectName }}</text>
          <text class="fl-badge" :class="'st-' + item.effectiveStatus.toLowerCase()">
            {{ item.statusLabel }} · {{ item.countdownText }}
          </text>
        </view>
        <text v-if="item.filingContactName || item.filingContactPhone" class="fl-meta">
          报备对接：{{ item.filingContactName || "-" }}{{ item.filingContactPhone ? ` · ${item.filingContactPhone}` : "" }}
        </text>
        <text class="fl-meta">到期时间：{{ item.expiresAt || "-" }}</text>
        <view class="fl-card-acts">
          <button class="fl-mini-btn soft" @click="copyText(item.filingText)">复制文案</button>
          <button v-if="item.effectiveStatus !== 'VISITED'" class="fl-mini-btn warn" @click="renewItem(item)">续报备</button>
          <button v-if="item.effectiveStatus !== 'VISITED'" class="fl-mini-btn ok" @click="markVisitedItem(item)">已到访确客</button>
        </view>
      </view>
    </view>

    <!-- 新建楼盘报备 -->
    <view class="fl-new-box">
      <text class="fl-sec-title">发起新报备</text>
      <input v-model="projectQuery" class="fl-input" placeholder="搜索北京/秦皇岛在售楼盘..." />
      <scroll-view scroll-x class="fl-proj-scroll" :show-scrollbar="false">
        <view class="fl-proj-chips">
          <button
            v-for="p in filteredProjects.slice(0, 12)"
            :key="p.id"
            class="fl-chip"
            :class="{ active: Number(form.projectId) === Number(p.id) }"
            @click="form.projectId = Number(p.id)"
          >
            {{ p.projectName }}
          </button>
        </view>
      </scroll-view>

      <view v-if="selectedProject && (selectedProject.filingContactName || selectedProject.filingContactPhone)" class="fl-contact-strip">
        <text class="fl-cs-label">该盘报备人</text>
        <text class="fl-cs-val">{{ selectedProject.filingContactName || "-" }} {{ selectedProject.filingContactPhone || "" }}</text>
      </view>

      <view class="fl-row">
        <text class="fl-row-label">到访</text>
        <button class="fl-chip" :class="{ active: form.visitPreset === 'TODAY_PM' }" @click="form.visitPreset = 'TODAY_PM'">今天下午</button>
        <button class="fl-chip" :class="{ active: form.visitPreset === 'TOMORROW_AM' }" @click="form.visitPreset = 'TOMORROW_AM'">明天上午</button>
        <button class="fl-chip" :class="{ active: form.visitPreset === 'WEEKEND' }" @click="form.visitPreset = 'WEEKEND'">本周末</button>
      </view>

      <view class="fl-row">
        <text class="fl-row-label">保护</text>
        <button class="fl-chip" :class="{ active: form.protectionDays === 7 }" @click="form.protectionDays = 7">7天</button>
        <button class="fl-chip" :class="{ active: form.protectionDays === 15 }" @click="form.protectionDays = 15">15天</button>
        <button class="fl-chip" :class="{ active: form.protectionDays === 30 }" @click="form.protectionDays = 30">30天</button>
      </view>

      <input v-model="form.remark" class="fl-input" placeholder="补充备注（选填，如：自驾到访/需专车接送）" />

      <view class="fl-preview-box">
        <text class="fl-preview-head">标准微信报备文案预览</text>
        <text class="fl-preview-body">{{ previewText }}</text>
      </view>
    </view>
  </AppModal>
</template>

<style scoped>
.fl-existing {
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fl-sec-title {
  display: block;
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}
.fl-card {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 10px 12px;
}
.fl-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 4px;
}
.fl-proj-name {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}
.fl-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
  flex-shrink: 0;
}
.fl-badge.st-active { background: #dcfce7; color: #15803d; }
.fl-badge.st-expiring_soon { background: #fef3c7; color: #b45309; }
.fl-badge.st-expired { background: #fee2e2; color: #b91c1c; }
.fl-badge.st-visited { background: #eff6ff; color: #1d4ed8; }
.fl-meta {
  display: block;
  font-size: 11.5px;
  color: #64748b;
  margin-top: 2px;
}
.fl-card-acts {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
.fl-mini-btn {
  margin: 0;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.fl-mini-btn::after,
.fl-chip::after {
  border: none;
}
.fl-mini-btn.soft { background: #eff6ff; color: #1d4ed8; }
.fl-mini-btn.warn { background: #fffbeb; color: #b45309; }
.fl-mini-btn.ok { background: #ecfdf5; color: #047857; }
.fl-new-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fl-input {
  width: 100%;
  height: 36px;
  min-height: 36px;
  line-height: 36px;
  padding: 0 10px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  font-size: 13px;
  color: #0f172a;
  box-sizing: border-box;
}
.fl-proj-scroll {
  width: 100%;
}
.fl-proj-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.fl-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.fl-row-label {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 600;
  min-width: 28px;
}
.fl-chip {
  margin: 0;
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #334155;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.fl-chip.active {
  background: #2563eb;
  color: #fff;
  font-weight: 600;
}
.fl-contact-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  border-radius: 8px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  font-size: 12px;
}
.fl-cs-label { color: #475569; }
.fl-cs-val { color: #1d4ed8; font-weight: 700; }
.fl-preview-box {
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  padding: 10px;
}
.fl-preview-head {
  display: block;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 4px;
}
.fl-preview-body {
  display: block;
  font-size: 12px;
  line-height: 1.6;
  color: #1e293b;
  white-space: pre-wrap;
}
</style>
