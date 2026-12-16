<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import ReTablePager from "./components/ReTablePager.vue";
import {
  createReOpportunityFiling,
  listAllReFilingsPaged,
  listReOpportunities,
  listReProjects,
  markReFilingVisited,
  renewReFiling,
  type ReProjectFilingRecord
} from "@/api/modules/real-estate";

const loading = ref(false);
const rows = ref<ReProjectFilingRecord[]>([]);
const keyword = ref("");
const statusFilter = ref<"ALL" | "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "VISITED">("ALL");
const page = ref(1);
const size = ref(20);
const total = ref(0);
const kpiTotals = reactive({
  total: 0,
  active: 0,
  expiring: 0,
  expired: 0,
  visited: 0
});

const createVisible = ref(false);
const saving = ref(false);
const opportunities = ref<any[]>([]);
const projects = ref<any[]>([]);

const form = reactive({
  opportunityId: undefined as number | undefined,
  projectId: undefined as number | undefined,
  expectedVisitAt: "",
  protectionDays: 15,
  remark: ""
});

const stats = computed(() => kpiTotals);
const filteredRows = computed(() => rows.value);

function tagType(st: string) {
  if (st === "ACTIVE") return "success";
  if (st === "EXPIRING_SOON") return "warning";
  if (st === "EXPIRED") return "danger";
  return "primary";
}

async function copyText(text: string, msg = "标准微信报备文案已复制到剪贴板") {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(msg);
  } catch {
    ElMessage.info("已生成文案，请手动复制");
  }
}

async function loadData() {
  loading.value = true;
  try {
    const res = await listAllReFilingsPaged({
      keyword: keyword.value.trim() || undefined,
      status: statusFilter.value,
      page: page.value,
      size: size.value
    });
    rows.value = res.items || [];
    total.value = res.total || 0;
    kpiTotals.total = res.totalAll || 0;
    kpiTotals.active = res.activeCount || 0;
    kpiTotals.expiring = res.expiringCount || 0;
    kpiTotals.expired = res.expiredCount || 0;
    kpiTotals.visited = res.visitedCount || 0;
  } finally {
    loading.value = false;
  }
}

watch([statusFilter, keyword], () => {
  page.value = 1;
  void loadData();
});

async function openCreate() {
  createVisible.value = true;
  if (!opportunities.value.length || !projects.value.length) {
    const [opps, projs] = await Promise.all([
      listReOpportunities({ page: 1, size: 100 }),
      listReProjects(false, { size: 100 })
    ]);
    opportunities.value = opps || [];
    projects.value = [...(projs || [])].sort((a, b) => {
      const ab = String(a.city || "").includes("北京") ? 0 : 1;
      const bb = String(b.city || "").includes("北京") ? 0 : 1;
      return ab - bb;
    });
  }
  if (!form.projectId && projects.value.length) {
    form.projectId = Number(projects.value[0].id);
  }
  if (!form.opportunityId && opportunities.value.length) {
    form.opportunityId = Number(opportunities.value[0].id);
  }
}

async function submitCreate() {
  if (!form.opportunityId || !form.projectId) {
    ElMessage.warning("请选择客户与报备楼盘");
    return;
  }
  saving.value = true;
  try {
    const created = await createReOpportunityFiling(form.opportunityId, {
      projectId: form.projectId,
      expectedVisitAt: form.expectedVisitAt || undefined,
      protectionDays: form.protectionDays,
      remark: form.remark.trim() || undefined
    });
    createVisible.value = false;
    form.remark = "";
    await loadData();
    await copyText(created.filingText, "报备成功，微信文案已自动复制");
  } finally {
    saving.value = false;
  }
}

async function handleRenew(row: ReProjectFilingRecord) {
  const updated = await renewReFiling(row.id, row.protectionDays || 15);
  await loadData();
  await copyText(updated.filingText, `已续报备 ${updated.protectionDays} 天并复制文案`);
}

async function handleVisited(row: ReProjectFilingRecord) {
  await markReFilingVisited(row.id);
  await loadData();
  ElMessage.success("已标记到访确客");
}

onMounted(() => {
  void loadData();
});
</script>

<template>
  <div class="filing-center">
    <div class="fc-header">
      <div>
        <h2 class="fc-title">项目报备与保护期预警中心</h2>
        <p class="fc-sub">统一追踪全团队新房报备记录、48 小时到期预警、一键续报备与标准微信报备单复制</p>
      </div>
      <div class="fc-head-acts">
        <el-button @click="loadData">刷新台账</el-button>
        <el-button type="primary" @click="openCreate">+ 新建楼盘报备</el-button>
      </div>
    </div>

    <div class="fc-kpi-grid">
      <div class="fc-kpi-card" @click="statusFilter = 'ALL'">
        <span class="kpi-label">总报备记录</span>
        <span class="kpi-val">{{ stats.total }}</span>
      </div>
      <div class="fc-kpi-card green" @click="statusFilter = 'ACTIVE'">
        <span class="kpi-label">有效保护中</span>
        <span class="kpi-val">{{ stats.active }}</span>
      </div>
      <div class="fc-kpi-card amber" @click="statusFilter = 'EXPIRING_SOON'">
        <span class="kpi-label">48h 即将到期</span>
        <span class="kpi-val">{{ stats.expiring }}</span>
      </div>
      <div class="fc-kpi-card red" @click="statusFilter = 'EXPIRED'">
        <span class="kpi-label">已过期需续报</span>
        <span class="kpi-val">{{ stats.expired }}</span>
      </div>
      <div class="fc-kpi-card blue" @click="statusFilter = 'VISITED'">
        <span class="kpi-label">已到访确客</span>
        <span class="kpi-val">{{ stats.visited }}</span>
      </div>
    </div>

    <div class="fc-toolbar">
      <el-input
        v-model="keyword"
        placeholder="搜索楼盘名称 / 客户姓名 / 脱敏手机 / 渠道顾问 / 报备对接人"
        clearable
        style="width: 340px"
      />
      <el-radio-group v-model="statusFilter" size="small">
        <el-radio-button value="ALL">全部 ({{ stats.total }})</el-radio-button>
        <el-radio-button value="ACTIVE">保护中 ({{ stats.active }})</el-radio-button>
        <el-radio-button value="EXPIRING_SOON">即将到期 ({{ stats.expiring }})</el-radio-button>
        <el-radio-button value="EXPIRED">已过期 ({{ stats.expired }})</el-radio-button>
        <el-radio-button value="VISITED">已到访 ({{ stats.visited }})</el-radio-button>
      </el-radio-group>
    </div>

    <el-table v-loading="loading" :data="filteredRows" border stripe style="width: 100%">
      <el-table-column label="报备楼盘与对接人" min-width="200">
        <template #default="{ row }">
          <div class="cell-main">{{ row.projectName }}</div>
          <div class="cell-sub">对接：{{ row.filingContactName || "-" }} {{ row.filingContactPhone || "" }}</div>
        </template>
      </el-table-column>
      <el-table-column label="客户信息" min-width="150">
        <template #default="{ row }">
          <div class="cell-main">{{ row.customerName || "-" }}</div>
          <div class="cell-sub">{{ row.customerPhoneMasked || "未留号码" }}</div>
        </template>
      </el-table-column>
      <el-table-column label="渠道顾问" min-width="130">
        <template #default="{ row }">
          <div class="cell-main">{{ row.advisorName || "-" }}</div>
          <div class="cell-sub">{{ row.advisorPhone || "" }}</div>
        </template>
      </el-table-column>
      <el-table-column prop="expectedVisitAt" label="预计到访" width="150" />
      <el-table-column label="保护期倒计时" width="175">
        <template #default="{ row }">
          <el-tag :type="tagType(row.effectiveStatus)" size="small">
            {{ row.statusLabel }} · {{ row.countdownText }}
          </el-tag>
          <div class="cell-sub" style="margin-top: 4px">至 {{ row.expiresAt }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="240" fixed="right">
        <template #default="{ row }">
          <el-button size="small" type="primary" link @click="copyText(row.filingText)">复制微信文案</el-button>
          <el-button v-if="row.effectiveStatus !== 'VISITED'" size="small" type="warning" link @click="handleRenew(row)">续报备</el-button>
          <el-button v-if="row.effectiveStatus !== 'VISITED'" size="small" type="success" link @click="handleVisited(row)">确认到访</el-button>
        </template>
      </el-table-column>
    </el-table>

    <ReTablePager
      v-model:page="page"
      v-model:size="size"
      :total="total"
      @change="loadData"
    />

    <el-dialog v-model="createVisible" title="新建楼盘报备（自动生成微信报备单）" width="540px" destroy-on-close>
      <el-form label-width="92px">
        <el-form-item label="选择客户" required>
          <el-select v-model="form.opportunityId" filterable placeholder="搜索客户姓名或需求标题" style="width: 100%">
            <el-option
              v-for="o in opportunities"
              :key="o.id"
              :label="`${o.primaryCustomerName || o.title}（${o.primaryCustomerPhoneMasked || o.title}）`"
              :value="o.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="报备楼盘" required>
          <el-select v-model="form.projectId" filterable placeholder="搜索北京/秦皇岛在售楼盘" style="width: 100%">
            <el-option
              v-for="p in projects"
              :key="p.id"
              :label="`${p.projectName}（${p.city || ''}${p.district ? '·' + p.district : ''}）`"
              :value="p.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="预计到访">
          <el-date-picker
            v-model="form.expectedVisitAt"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss"
            placeholder="默认 4 小时后到访"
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
        <el-form-item label="备注说明">
          <el-input v-model="form.remark" placeholder="选填，如：自驾到访 / 需专车接送" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitCreate">保存报备并复制发微信</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.filing-center { background: #fff; border-radius: 14px; padding: 20px; border: 1px solid #e7edf5; }
.fc-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; }
.fc-title { margin: 0; font-size: 20px; font-weight: 700; color: #0f172a; }
.fc-sub { margin: 4px 0 0; font-size: 13px; color: #64748b; }
.fc-head-acts { display: flex; gap: 8px; }
.fc-kpi-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-bottom: 16px; }
.fc-kpi-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; cursor: pointer; transition: all 0.15s ease; }
.fc-kpi-card:hover { border-color: #93c5fd; transform: translateY(-1px); }
.kpi-label { display: block; font-size: 12px; color: #64748b; }
.kpi-val { display: block; font-size: 24px; font-weight: 800; color: #0f172a; margin-top: 4px; }
.fc-kpi-card.green .kpi-val { color: #16a34a; }
.fc-kpi-card.amber .kpi-val { color: #d97706; }
.fc-kpi-card.red .kpi-val { color: #dc2626; }
.fc-kpi-card.blue .kpi-val { color: #2563eb; }
.fc-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.cell-main { font-weight: 600; color: #0f172a; }
.cell-sub { font-size: 12px; color: #64748b; }
</style>
