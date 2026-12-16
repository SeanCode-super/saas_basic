<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  createReOpportunityFiling,
  listReOpportunityFilings,
  listReProjects,
  markReFilingVisited,
  renewReFiling,
  type ReProjectFilingRecord
} from "../../../api/modules/real-estate";

const props = defineProps<{
  modelValue: boolean;
  opportunityId?: number;
  customerName?: string;
  customerPhoneMasked?: string;
  advisorName?: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "updated"): void;
}>();

const loading = ref(false);
const saving = ref(false);
const filings = ref<ReProjectFilingRecord[]>([]);
const projects = ref<any[]>([]);

const form = reactive({
  projectId: undefined as number | undefined,
  expectedVisitAt: "",
  protectionDays: 15,
  remark: ""
});

const selectedProject = computed(() =>
  projects.value.find((p) => Number(p.id) === Number(form.projectId)) || null
);

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function defaultVisitStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00:00`;
}

const previewText = computed(() => {
  const p = selectedProject.value;
  if (!p) return "请选择要报备的在售项目";
  const visitDisplay = (form.expectedVisitAt || defaultVisitStr()).replace("T", " ").slice(0, 16);
  const exp = new Date(Date.now() + form.protectionDays * 86400 * 1000);
  const expDate = `${exp.getFullYear()}-${pad(exp.getMonth() + 1)}-${pad(exp.getDate())}`;
  return [
    `【新房报备】${p.projectName}`,
    `客户称呼：${props.customerName || "意向客户"}`,
    `客户电话：${props.customerPhoneMasked || "到访现场补录"}`,
    `预计到访：${visitDisplay}`,
    `渠道顾问：${props.advisorName || "-"}`,
    p.filingContactName || p.filingContactPhone
      ? `报备对接：${p.filingContactName || "-"}${p.filingContactPhone ? `（${p.filingContactPhone}）` : ""}`
      : "",
    `保护周期：${form.protectionDays}天（至 ${expDate}）`,
    form.remark.trim() ? `备注说明：${form.remark.trim()}` : ""
  ]
    .filter(Boolean)
    .join("\n");
});

function tagType(st: string) {
  if (st === "ACTIVE") return "success";
  if (st === "EXPIRING_SOON") return "warning";
  if (st === "EXPIRED") return "danger";
  return "primary";
}

async function copyText(text: string, msg = "标准报备文案已复制，可直接发微信") {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(msg);
  } catch {
    ElMessage.info("已生成报备文案，请手动复制");
  }
}

async function loadAll() {
  if (!props.opportunityId) return;
  loading.value = true;
  try {
    const [fl, ps] = await Promise.all([
      listReOpportunityFilings(props.opportunityId),
      projects.value.length ? Promise.resolve(projects.value) : listReProjects(false, { size: 100 })
    ]);
    filings.value = fl;
    projects.value = [...(ps || [])].sort((a, b) => {
      const ab = String(a.city || "").includes("北京") ? 0 : 1;
      const bb = String(b.city || "").includes("北京") ? 0 : 1;
      return ab - bb;
    });
    if (!form.projectId && projects.value.length) {
      form.projectId = Number(projects.value[0].id);
    }
    if (!form.expectedVisitAt) {
      form.expectedVisitAt = defaultVisitStr();
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) void loadAll();
  }
);

async function submitFiling() {
  if (!props.opportunityId || !form.projectId) {
    ElMessage.warning("请先选择报备楼盘");
    return;
  }
  saving.value = true;
  try {
    const created = await createReOpportunityFiling(props.opportunityId, {
      projectId: form.projectId,
      expectedVisitAt: form.expectedVisitAt || defaultVisitStr(),
      protectionDays: form.protectionDays,
      remark: form.remark.trim() || undefined
    });
    form.remark = "";
    await loadAll();
    emit("updated");
    await copyText(created.filingText || previewText.value, "报备成功，文案已复制到剪贴板");
  } finally {
    saving.value = false;
  }
}

async function handleRenew(row: ReProjectFilingRecord) {
  const updated = await renewReFiling(row.id, row.protectionDays || 15);
  await loadAll();
  emit("updated");
  await copyText(updated.filingText, `已续报备 ${updated.protectionDays} 天并复制文案`);
}

async function handleVisited(row: ReProjectFilingRecord) {
  await markReFilingVisited(row.id);
  await loadAll();
  emit("updated");
  ElMessage.success("已标记到访确客");
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="一键生成楼盘报备单 · 保护期追踪"
    width="680px"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-loading="loading" class="filing-dialog-body">
      <div v-if="filings.length" class="filing-list-section">
        <div class="sec-title">已报备楼盘与保护期倒计时（{{ filings.length }}）</div>
        <div v-for="item in filings" :key="item.id" class="filing-row-card">
          <div class="row-top">
            <span class="proj-name">{{ item.projectName }}</span>
            <el-tag size="small" :type="tagType(item.effectiveStatus)">
              {{ item.statusLabel }} · {{ item.countdownText }}
            </el-tag>
          </div>
          <div class="row-meta">
            <span>报备对接：{{ item.filingContactName || "-" }} {{ item.filingContactPhone || "" }}</span>
            <span>到期时间：{{ item.expiresAt }}</span>
          </div>
          <div class="row-actions">
            <el-button size="small" type="primary" plain @click="copyText(item.filingText)">复制微信文案</el-button>
            <el-button v-if="item.effectiveStatus !== 'VISITED'" size="small" type="warning" plain @click="handleRenew(item)">续报备</el-button>
            <el-button v-if="item.effectiveStatus !== 'VISITED'" size="small" type="success" plain @click="handleVisited(item)">确认到访</el-button>
          </div>
        </div>
      </div>

      <div class="filing-create-section">
        <div class="sec-title">发起新报备</div>
        <el-form label-width="96px" size="default">
          <el-form-item label="报备楼盘" required>
            <el-select v-model="form.projectId" filterable placeholder="搜索并选择在售楼盘" style="width: 100%">
              <el-option
                v-for="p in projects"
                :key="p.id"
                :label="`${p.projectName}（${p.city || ''}${p.district ? '·' + p.district : ''}）`"
                :value="p.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item v-if="selectedProject && (selectedProject.filingContactName || selectedProject.filingContactPhone)" label="案场报备人">
            <el-tag type="info" effect="plain">
              {{ selectedProject.filingContactName || "-" }} · {{ selectedProject.filingContactPhone || "-" }}
            </el-tag>
          </el-form-item>
          <el-form-item label="预计到访">
            <el-date-picker
              v-model="form.expectedVisitAt"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ss"
              placeholder="选择预计到访时间"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="保护周期">
            <el-radio-group v-model="form.protectionDays">
              <el-radio-button :value="7">7 天</el-radio-button>
              <el-radio-button :value="15">15 天（推荐）</el-radio-button>
              <el-radio-button :value="30">30 天</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="报备备注">
            <el-input v-model="form.remark" placeholder="选填，如：自驾到访 / 需专车接送" />
          </el-form-item>
        </el-form>

        <div class="preview-box">
          <div class="preview-label">标准微信报备文案预览</div>
          <pre class="preview-pre">{{ previewText }}</pre>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">关闭</el-button>
      <el-button type="primary" :loading="saving" @click="submitFiling">保存报备并复制发微信</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.filing-dialog-body { display: flex; flex-direction: column; gap: 16px; }
.sec-title { font-size: 14px; font-weight: 700; color: #0f172a; margin-bottom: 10px; }
.filing-list-section { display: flex; flex-direction: column; gap: 8px; }
.filing-row-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
.row-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.proj-name { font-size: 14px; font-weight: 700; color: #0f172a; }
.row-meta { display: flex; justify-content: space-between; font-size: 12px; color: #64748b; margin-bottom: 8px; }
.row-actions { display: flex; gap: 8px; }
.preview-box { background: #f8fbff; border: 1px dashed #93c5fd; border-radius: 10px; padding: 12px; }
.preview-label { font-size: 12px; font-weight: 600; color: #1d4ed8; margin-bottom: 6px; }
.preview-pre { margin: 0; font-family: inherit; font-size: 13px; line-height: 1.65; color: #1e293b; white-space: pre-wrap; }
</style>
