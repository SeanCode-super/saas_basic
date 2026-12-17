<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import {
  ElMessage
} from "element-plus";
import {
  Download
} from "@element-plus/icons-vue";
import { fetchHighRiskCatalog, type HighRiskCatalogItem } from "@/api/modules/audit";
import { formatEnumLabel } from "@/utils/display-format";

const CATEGORY_LABELS: Record<string, string> = {
  TENANT: "租户",
  IAM: "权限",
  SYSTEM: "系统",
  DATA: "数据",
  EXPORT: "导出",
  FINANCE: "财务",
  INTEGRATION: "集成",
  SCHEDULER: "调度",
  CRM: "客户管理",
  ERP: "进销存",
  REAL_ESTATE: "房产业务",
  DYNAMIC: "动态业务",
  WORKFLOW: "审批流程",
  AI: "AI 能力",
  FILE: "文件存储",
  AUDIT: "安全审计"
};

const ACTION_NAME_TRANSLATIONS: Record<string, string> = {
  "User-Person binding write": "用户与员工档案绑定写入",
  "User-Person binding update": "用户与员工档案绑定更新",
  "User-Person binding lifecycle": "用户与员工档案状态变更",
  "User-Person binding delete": "用户与员工档案解绑删除",
  "User-Person binding": "用户与员工档案绑定",
  "Role permission grant": "角色权限分配",
  "Tenant lifecycle update": "租户生命周期变更"
};

function formatCatalogCategory(cat?: string): string {
  if (!cat) return "-";
  return CATEGORY_LABELS[cat.toUpperCase()] || formatEnumLabel(cat);
}

function formatCatalogActionName(name?: string): string {
  if (!name) return "-";
  const trimmed = name.trim();
  if (ACTION_NAME_TRANSLATIONS[trimmed]) return ACTION_NAME_TRANSLATIONS[trimmed];
  return trimmed
    .replace(/User-Person binding write/gi, "用户与员工档案绑定写入")
    .replace(/User-Person binding update/gi, "用户与员工档案绑定更新")
    .replace(/User-Person binding lifecycle/gi, "用户与员工档案状态变更")
    .replace(/User-Person binding delete/gi, "用户与员工档案解绑删除")
    .replace(/User-Person binding/gi, "用户与员工档案绑定");
}

const catalog = ref<HighRiskCatalogItem[]>([]);
const loading = ref(false);
const searchKeyword = ref("");
const categoryFilter = ref("");

const filteredList = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase();
  return catalog.value.filter((item) => {
    const matchesKw =
      !kw ||
      item.name.toLowerCase().includes(kw) ||
      item.code.toLowerCase().includes(kw) ||
      item.urlPattern.toLowerCase().includes(kw);
    const matchesCat = !categoryFilter.value || item.category === categoryFilter.value;
    return matchesKw && matchesCat;
  });
});

async function loadCatalog() {
  loading.value = true;
  try {
    catalog.value = await fetchHighRiskCatalog();
  } catch (error: any) {
    ElMessage.error(error?.response?.data?.message ?? "加载高风险管控目录失败");
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadCatalog();
});

function exportCatalog() {
  const content = JSON.stringify(catalog.value, null, 2);
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `high-risk-action-catalog-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  ElMessage.success("高风险动作目录清单已导出！");
}
</script>

<template>
  <el-card shadow="never">
    <template #header>
      <div class="panel-header">
        <div>
          <h3>高风险动作管控目录</h3>
          <p>等保要求明确定义哪些属于高危动作，并落实必须审计、双人审批与敏感字段脱敏。</p>
        </div>
        <div>
          <el-button :icon="Download" plain @click="exportCatalog">导出目录定义</el-button>
        </div>
      </div>
    </template>

    <div class="filter-bar">
      <el-input
        v-model="searchKeyword"
        placeholder="搜索动作代码或名称..."
        clearable
        style="width: 240px"
      />
      <el-select v-model="categoryFilter" placeholder="按业务领域筛选" clearable style="width: 180px">
        <el-option label="身份与权限" value="IAM" />
        <el-option label="多租户控制" value="TENANT" />
        <el-option label="系统治理" value="SYSTEM" />
        <el-option label="集成与数据源" value="INTEGRATION" />
        <el-option label="数据与导出" value="DATA" />
        <el-option label="任务调度" value="SCHEDULER" />
        <el-option label="客户管理" value="CRM" />
        <el-option label="进销存" value="ERP" />
        <el-option label="房产业务" value="REAL_ESTATE" />
      </el-select>
    </div>

    <el-table v-loading="loading" :data="filteredList" stripe style="width: 100%">
      <el-table-column prop="riskLevel" label="风险定级" width="130">
        <template #default="{ row }">
          <el-tag v-if="row.riskLevel === 'P0_CRITICAL'" size="small" type="danger" effect="plain">极高危</el-tag>
          <el-tag v-else-if="row.riskLevel === 'P1_HIGH'" size="small" type="warning" effect="plain">高危</el-tag>
          <el-tag v-else size="small" type="info" effect="plain">中危</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="name" label="敏感动作" min-width="165" show-overflow-tooltip>
        <template #default="{ row }">
          <div style="font-weight: 500" :title="row.code">{{ formatCatalogActionName(row.name) }}</div>
        </template>
      </el-table-column>
      <el-table-column prop="category" label="领域" width="96" align="center">
        <template #default="{ row }">
          <el-tag size="small" type="info" effect="plain">{{ formatCatalogCategory(row.category) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="requireApproval" label="审批" width="88" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.requireApproval" size="small" type="danger" effect="plain">需审批</el-tag>
          <span v-else style="color: #64748b; font-size: 12px;">直行</span>
        </template>
      </el-table-column>
      <el-table-column prop="maskingPolicy" label="脱敏策略" min-width="126" show-overflow-tooltip />
      <el-table-column prop="retentionDays" label="留存" width="76" align="right">
        <template #default="{ row }">
          <span class="mono-code">{{ row.retentionDays }} 天</span>
        </template>
      </el-table-column>
    </el-table>
  </el-card>
</template>

<style scoped lang="scss">
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.filter-bar {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.mono-code {
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 12px;
  color: var(--sb-text-secondary);
}
</style>
