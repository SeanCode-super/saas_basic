<script setup lang="ts">
import {
  onMounted,
  reactive,
  ref
} from "vue";
import { ElMessage } from "element-plus";
import {
  Download,
  Operation,
  Refresh,
  Search,
  Setting,
  User,
  View
} from "@element-plus/icons-vue";
import { fetchLoginLogs, fetchOperationLogDiff, fetchOperationLogs } from "@/api/modules/audit";
import type { LoginLog, OperationLog, OperationLogDiffResponse } from "@/api/modules/audit";
import ExportDialog from "@/components/platform/ExportDialog.vue";
import { formatDateTime, formatEntityTableName, formatEnumLabel, formatUserDisplay } from "@/utils/display-format";

defineProps<{
  auditPolicy: {
    retentionDays: number;
    recordPermissionChange: boolean;
    recordConfigChange: boolean;
    recordDataExport: boolean;
    recordFileDownload: boolean;
  };
  savePolicy: (message: string) => void;
}>();

const activeTab = ref("operations");
const loadingOperations = ref(false);
const loadingLogins = ref(false);

const operationLogs = ref<OperationLog[]>([]);
const loginLogs = ref<LoginLog[]>([]);

const opFilter = reactive({
  bizModule: "",
  operationType: ""
});

const loginFilter = reactive({
  username: "",
  success: ""
});

// Detail Drawer
const detailDrawerVisible = ref(false);
const activeLogDetail = ref<Record<string, any> | null>(null);
const activeLogDiff = ref<OperationLogDiffResponse | null>(null);
const diffLoading = ref(false);

async function loadOperationLogs() {
  loadingOperations.value = true;
  try {
    operationLogs.value = await fetchOperationLogs({
      bizModule: opFilter.bizModule || undefined,
      operationType: opFilter.operationType || undefined
    });
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "加载操作审计日志失败");
  } finally {
    loadingOperations.value = false;
  }
}

async function loadLoginLogs() {
  loadingLogins.value = true;
  try {
    const successParam = loginFilter.success === "" ? undefined : loginFilter.success === "true";
    loginLogs.value = await fetchLoginLogs({
      username: loginFilter.username || undefined,
      success: successParam
    });
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || "加载登录审计日志失败");
  } finally {
    loadingLogins.value = false;
  }
}

function handleTabChange(tab: any) {
  if (tab === "operations" && !operationLogs.value.length) {
    loadOperationLogs();
  } else if (tab === "logins" && !loginLogs.value.length) {
    loadLoginLogs();
  }
}

async function openDetail(row: Record<string, any>) {
  activeLogDetail.value = row;
  activeLogDiff.value = null;
  detailDrawerVisible.value = true;
  if (row.bizModule && row.id) {
    diffLoading.value = true;
    try {
      activeLogDiff.value = await fetchOperationLogDiff(row.id);
    } catch {
      activeLogDiff.value = null;
    } finally {
      diffLoading.value = false;
    }
  }
}

const auditExportVisible = ref(false);
const auditExportMode = ref<"operations" | "logins">("operations");

function exportCsv(type: "operations" | "logins") {
  auditExportMode.value = type;
  auditExportVisible.value = true;
}

const MODULE_LABELS: Record<string, string> = {
  iam: "身份权限",
  tenant: "租户中心",
  system: "系统设置",
  file: "文件中心",
  integration: "外部集成",
  scheduler: "任务调度",
  codegen: "应用生成",
  audit: "安全审计",
  workflow: "审批流程",
  crm: "客户管理",
  erp: "进销存",
  ai: "AI 能力",
  real_estate: "房产业务",
  organization: "组织与成员",
  org: "组织与成员"
};

function formatAuditModule(mod?: string): string {
  if (!mod) return "-";
  return MODULE_LABELS[mod.toLowerCase()] || formatEnumLabel(mod);
}

onMounted(() => {
  void Promise.all([loadOperationLogs(), loadLoginLogs()]);
});
</script>

<template>
  <div class="audit-trail-container">
    <el-tabs v-model="activeTab" type="border-card" class="audit-tabs" @tab-change="handleTabChange">
      <!-- Tab 1: Operation Logs -->
      <el-tab-pane name="operations">
        <template #label>
          <span class="tab-label">
            <el-icon><Operation /></el-icon>
            <span>业务操作审计</span>
            <el-badge :value="operationLogs.length" type="primary" class="tab-badge" />
          </span>
        </template>

        <div class="table-toolbar">
          <div class="filter-group">
            <el-input
              v-model="opFilter.bizModule"
              placeholder="按模块筛选"
              clearable
              style="width: 150px"
              @keyup.enter="loadOperationLogs"
            />
            <el-input
              v-model="opFilter.operationType"
              placeholder="按动作筛选"
              clearable
              style="width: 150px"
              @keyup.enter="loadOperationLogs"
            />
            <el-button type="primary" :icon="Search" @click="loadOperationLogs">查询</el-button>
            <el-button :icon="Refresh" @click="opFilter.bizModule = ''; opFilter.operationType = ''; loadOperationLogs()">重置</el-button>
          </div>
          <div class="action-group">
            <el-button :icon="Download" plain @click="exportCsv('operations')">导出</el-button>
            <el-button :icon="Refresh" :loading="loadingOperations" @click="loadOperationLogs">刷新</el-button>
          </div>
        </div>

        <el-table :data="operationLogs" stripe v-loading="loadingOperations" style="width: 100%" max-height="620">
          <el-table-column prop="occurredAt" label="操作时间" width="152">
            <template #default="{ row }">
              <span class="mono-text">{{ formatDateTime(row.occurredAt) }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="operatorName" label="操作人" min-width="112" show-overflow-tooltip>
            <template #default="{ row }">
              <el-tag size="small" type="info" effect="plain">{{ formatUserDisplay(row.operatorName) !== '-' ? formatUserDisplay(row.operatorName) : `用户 #${row.operatorUserId}` }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="bizModule" label="模块" min-width="96">
            <template #default="{ row }">
              <el-tag size="small" type="primary">{{ formatAuditModule(row.bizModule) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="operationType" label="操作动作" min-width="124" show-overflow-tooltip>
            <template #default="{ row }">
              <el-tag size="small" :type="row.operationType?.includes('DELETE') ? 'danger' : row.operationType?.includes('UPDATE') ? 'warning' : 'success'">
                {{ formatEnumLabel(row.operationType) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="业务对象" min-width="160" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="mono-text">{{ formatEntityTableName(row.bizId ? `${row.bizType}: ${row.bizId}` : row.bizType) }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="success" label="结果" width="70" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.success" size="small" type="success" effect="light">成功</el-tag>
              <el-tag v-else size="small" type="danger" effect="light">失败</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="72" align="center">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="openDetail(row)">详情</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 2: Login Logs -->
      <el-tab-pane name="logins">
        <template #label>
          <span class="tab-label">
            <el-icon><User /></el-icon>
            <span>登录认证审计</span>
            <el-badge :value="loginLogs.length" type="success" class="tab-badge" />
          </span>
        </template>

        <div class="table-toolbar">
          <div class="filter-group">
            <el-input
              v-model="loginFilter.username"
              placeholder="账号名称..."
              clearable
              style="width: 180px"
              @keyup.enter="loadLoginLogs"
            />
            <el-select v-model="loginFilter.success" placeholder="登录状态" clearable style="width: 140px">
              <el-option label="登录成功" value="true" />
              <el-option label="登录失败" value="false" />
            </el-select>
            <el-button type="primary" :icon="Search" @click="loadLoginLogs">查询</el-button>
            <el-button :icon="Refresh" @click="loginFilter.username = ''; loginFilter.success = ''; loadLoginLogs()">重置</el-button>
          </div>
          <div class="action-group">
            <el-button :icon="Download" plain @click="exportCsv('logins')">导出</el-button>
            <el-button :icon="Refresh" :loading="loadingLogins" @click="loadLoginLogs">刷新</el-button>
          </div>
        </div>

        <el-table :data="loginLogs" stripe v-loading="loadingLogins" style="width: 100%" max-height="620">
          <el-table-column prop="occurredAt" label="登录时间" width="152">
            <template #default="{ row }">
              <span class="mono-text">{{ formatDateTime(row.occurredAt) }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="username" label="登录账号" width="124" show-overflow-tooltip />
          <el-table-column prop="loginType" label="认证方式" width="96">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">{{ formatEnumLabel(row.loginType || 'PASSWORD') }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="loginIp" label="客户端 IP" width="126" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="mono-text">{{ row.loginIp }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="success" label="结果" width="84" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.success" size="small" type="success">成功</el-tag>
              <el-tag v-else size="small" type="danger">拦截</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="failReason" label="说明" min-width="120" show-overflow-tooltip>
            <template #default="{ row }">
              <span v-if="row.failReason" style="color: #ef4444; font-size: 13px;">{{ row.failReason }}</span>
              <span v-else style="color: #64748b; font-size: 13px;">凭证核验通过</span>
            </template>
          </el-table-column>
          <el-table-column label="详情" width="64" align="center">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="openDetail(row)">查看</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 3: Retention Policy -->
      <el-tab-pane name="policy">
        <template #label>
          <span class="tab-label">
            <el-icon><Setting /></el-icon>
            <span>审计留痕基线与策略</span>
          </span>
        </template>

        <div class="policy-wrapper">
          <div class="policy-card">
            <h4>审计日志保留周期与事件捕获</h4>
            <p>关键动作必须纳入统一审计目录，按企业等保三级要求至少留存 180 天。</p>
            <el-form label-position="top" style="max-width: 600px; margin-top: 20px;">
              <el-form-item label="审计保留天数 (合规底线 180 天)">
                <el-input-number v-model="auditPolicy.retentionDays" :min="30" :max="3650" style="width: 100%" />
              </el-form-item>
              <el-form-item>
                <el-switch v-model="auditPolicy.recordPermissionChange" active-text="记录权限变更事件 (角色、接口、菜单、数据范围)" />
              </el-form-item>
              <el-form-item>
                <el-switch v-model="auditPolicy.recordConfigChange" active-text="记录系统与租户配置变更事件" />
              </el-form-item>
              <el-form-item>
                <el-switch v-model="auditPolicy.recordDataExport" active-text="记录大规模数据导出高危事件" />
              </el-form-item>
              <el-form-item>
                <el-switch v-model="auditPolicy.recordFileDownload" active-text="记录机密文件下载事件" />
              </el-form-item>
              <el-button type="primary" @click="savePolicy('审计留痕基线与策略已持久化生效')">保存留痕策略</el-button>
            </el-form>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- Detail Drawer -->
    <el-drawer v-model="detailDrawerVisible" title="审计日志全景详情" size="640px">
      <div v-if="activeLogDetail" class="detail-box">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="记录 ID">{{ activeLogDetail.id }}</el-descriptions-item>
          <el-descriptions-item label="租户 ID">{{ activeLogDetail.tenantId }}</el-descriptions-item>
          <el-descriptions-item label="操作时间">{{ formatDateTime(activeLogDetail.occurredAt) }}</el-descriptions-item>
          <el-descriptions-item label="操作/登录人">{{ formatUserDisplay(activeLogDetail.operatorName || activeLogDetail.username) }}</el-descriptions-item>
          <el-descriptions-item v-if="activeLogDetail.bizModule" label="业务模块">{{ formatAuditModule(activeLogDetail.bizModule) }}</el-descriptions-item>
          <el-descriptions-item v-if="activeLogDetail.operationType" label="操作动作">{{ formatEnumLabel(activeLogDetail.operationType) }}</el-descriptions-item>
          <el-descriptions-item v-if="activeLogDetail.bizType" label="对象类型">{{ formatEntityTableName(activeLogDetail.bizType) }}</el-descriptions-item>
          <el-descriptions-item v-if="activeLogDetail.bizId" label="对象标识">{{ activeLogDetail.bizId }}</el-descriptions-item>
          <el-descriptions-item v-if="activeLogDetail.loginIp" label="客户端 IP">{{ activeLogDetail.loginIp }}</el-descriptions-item>
          <el-descriptions-item label="执行结果">
            <el-tag :type="activeLogDetail.success ? 'success' : 'danger'">{{ activeLogDetail.success ? '成功' : '失败' }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item v-if="activeLogDetail.failReason" label="失败原因">{{ activeLogDetail.failReason }}</el-descriptions-item>
        </el-descriptions>
        <div v-if="activeLogDetail.bizModule" v-loading="diffLoading" style="margin-top: 16px;">
          <h4 style="margin-bottom: 8px; font-size: 14px; color: #1e293b;">字段级变更对照</h4>
          <el-table
            v-if="activeLogDiff && activeLogDiff.changedFields?.length"
            :data="activeLogDiff.changedFields"
            border
            size="small"
            data-manual-columns
          >
            <el-table-column prop="fieldPath" label="字段路径" width="130">
              <template #default="{ row }"><code class="mono-text">{{ row.fieldPath }}</code></template>
            </el-table-column>
            <el-table-column prop="changeType" label="类型" width="84" align="center">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="row.changeType === 'ADDED' ? 'success' : row.changeType === 'REMOVED' ? 'danger' : 'warning'"
                >
                  {{ formatEnumLabel(row.changeType) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="beforeValue" label="变更前" min-width="170">
              <template #default="{ row }"><div class="diff-val-wrap">{{ row.beforeValue || "-" }}</div></template>
            </el-table-column>
            <el-table-column prop="afterValue" label="变更后" min-width="170">
              <template #default="{ row }"><div class="diff-val-wrap">{{ row.afterValue || "-" }}</div></template>
            </el-table-column>
          </el-table>
          <el-empty v-else description="该记录未包含结构化前后对比字段" :image-size="48" />
        </div>
        <div class="json-dump">
          <h4>原始事件载荷</h4>
          <pre>{{ JSON.stringify({ ...activeLogDetail, occurredAt: formatDateTime(activeLogDetail.occurredAt) }, null, 2) }}</pre>
        </div>
      </div>
    </el-drawer>

    <ExportDialog
      v-model:visible="auditExportVisible"
      :source-code="auditExportMode === 'operations' ? 'audit_operation_log' : ''"
      :default-title="auditExportMode === 'operations' ? '操作审计与风控轨迹日志' : '登录安全审计日志'"
      :ad-hoc-rows="auditExportMode === 'logins' ? (loginLogs as unknown as Array<Record<string, unknown>>) : []"
    />
  </div>
</template>

<style scoped lang="scss">
.audit-trail-container {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.audit-tabs {
  background: rgba(255, 255, 255, 0.90);
  backdrop-filter: blur(28px) saturate(210%) contrast(104%);
  -webkit-backdrop-filter: blur(28px) saturate(210%) contrast(104%);
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.88);
  box-shadow: inset 0 1.5px 2px 0 rgba(255, 255, 255, 0.98), 0 16px 40px -10px rgba(12, 34, 56, 0.08);
}

.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}

.tab-badge {
  margin-left: 4px;
}

.table-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: var(--sb-surface-soft, #f8fafc);
  border-radius: var(--sb-radius-sm);
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.filter-group,
.action-group {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mono-text {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: var(--sb-text-secondary);
}

.diff-val-wrap {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 12px;
  line-height: 1.45;
  color: #1e293b;
}

.policy-wrapper {
  padding: 16px 20px;
}

.policy-card {
  h4 {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 600;
  }

  p {
    margin: 0;
    font-size: 13px;
    color: var(--sb-text-secondary);
  }
}

.detail-box {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.json-dump {
  h4 {
    margin: 8px 0;
    font-size: 14px;
    font-weight: 600;
  }

  pre {
    background: #0f172a;
    color: #38bdf8;
    padding: 12px;
    border-radius: 6px;
    font-size: 12px;
    overflow-x: auto;
    max-height: 280px;
  }
}
</style>
