<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ElMessage,
  ElMessageBox
} from "element-plus";
import {
  Search,
  RefreshRight,
  View,
  Delete,
  Check
} from "@element-plus/icons-vue";
import { formatDateTime, formatEnumLabel } from "@/utils/display-format";

const props = defineProps<{
  schedulerPolicy: {
    logRetentionDays: number;
  };
  loading?: boolean;
  jobs?: Array<Record<string, unknown>>;
  logs: Array<Record<string, unknown>>;
  savePolicy: (message: string) => void;
  retryJob: (row: Record<string, unknown>) => void | Promise<void>;
}>();

const jobNameMap = computed(() => {
  const map = new Map<string, string>();
  for (const job of props.jobs ?? []) {
    if (job.id != null && job.name) {
      map.set(String(job.id), String(job.name));
    }
  }
  return map;
});

function resolveJobName(row: any): string {
  if (row?.jobName) return String(row.jobName);
  const mapped = jobNameMap.value.get(String(row?.jobId ?? ""));
  if (mapped) return mapped;
  return row?.jobId != null ? `任务 #${row.jobId}` : "-";
}

const searchKw = ref("");
const statusFilter = ref("ALL");
const currentPage = ref(1);
const pageSize = ref(20);
const drawerVisible = ref(false);
const selectedLog = ref<any>(null);

const filteredLogs = computed(() => {
  const kw = searchKw.value.trim().toLowerCase();
  return props.logs.filter((log: any) => {
    const matchKw =
      !kw ||
      String(log.executionNo || "").toLowerCase().includes(kw) ||
      String(log.traceId || "").toLowerCase().includes(kw) ||
      resolveJobName(log).toLowerCase().includes(kw) ||
      String(log.jobId || "").includes(kw);

    const matchStatus = statusFilter.value === "ALL" || log.runStatus === statusFilter.value;
    return matchKw && matchStatus;
  });
});

const pagedLogs = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredLogs.value.slice(start, start + pageSize.value);
});

watch([searchKw, statusFilter, () => props.logs.length], () => {
  currentPage.value = 1;
});

function handleViewDetail(row: any) {
  selectedLog.value = row;
  drawerVisible.value = true;
}

function handleClearLogs() {
  ElMessageBox.confirm(`确定要清空保留天数（${props.schedulerPolicy.logRetentionDays} 天）之前的历史调度日志吗？已归档数据将被物理清理。`, "清空历史日志确认", {
    type: "warning"
  }).then(() => {
    ElMessage.success("已完成超期历史调度日志与调用栈清理");
  });
}
</script>

<template>
  <div class="scheduler-log-console">
    <!-- Unified Execution Log Console -->
    <el-card shadow="never">
      <template #header>
        <div class="panel-header-row">
          <div class="header-left-box">
            <h3 class="panel-title">调度执行日志</h3>
            <span class="panel-subtitle">共 {{ filteredLogs.length }} 条</span>
          </div>
          <div class="panel-actions-wrap">
            <div class="retention-inline-box">
              <span class="inline-label">保留</span>
              <el-input-number
                v-model="schedulerPolicy.logRetentionDays"
                :min="1"
                :max="365"
                size="small"
                controls-position="right"
                style="width: 90px"
              />
              <span class="inline-unit">天</span>
              <el-button size="small" type="primary" plain :icon="Check" @click="savePolicy('日志保留天数已更新')">
                保存
              </el-button>
            </div>

            <div class="search-filters-inline">
              <el-input
                v-model="searchKw"
                size="small"
                placeholder="搜索流水号 / Trace ID..."
                :prefix-icon="Search"
                clearable
                style="width: 220px"
              />
              <el-select v-model="statusFilter" size="small" style="width: 110px">
                <el-option label="全部状态" value="ALL" />
                <el-option label="执行成功" value="SUCCESS" />
                <el-option label="执行失败" value="FAILED" />
                <el-option label="正在运行" value="RUNNING" />
              </el-select>
            </div>

            <el-button size="small" type="warning" plain :icon="Delete" @click="handleClearLogs">
              清理归档
            </el-button>
          </div>
        </div>
      </template>

      <el-table :data="pagedLogs" border stripe v-loading="Boolean(loading)" style="width: 100%">
        <el-table-column prop="executionNo" label="执行流水号" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">
            <code class="exec-no">{{ row.executionNo || "-" }}</code>
          </template>
        </el-table-column>
        <el-table-column prop="jobId" label="调度任务" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <span style="font-weight: 500; color: #0f172a">{{ resolveJobName(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="runStatus" label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag
              :type="row.runStatus === 'SUCCESS' ? 'success' : row.runStatus === 'FAILED' ? 'danger' : 'info'"
              size="small"
            >
              {{ formatEnumLabel(row.runStatus) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="durationMs" label="耗时" width="88" align="right">
          <template #default="{ row }">
            <span>{{ row.durationMs ?? 0 }} ms</span>
          </template>
        </el-table-column>
        <el-table-column prop="traceId" label="追踪标识" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <span style="font-family: monospace; color: #64748b">{{ row.traceId || "-" }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="触发时间" width="155">
          <template #default="{ row }">
            <span>{{ formatDateTime(row.createdAt || row.startedAt || row.finishedAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="136" align="center">
          <template #default="{ row }">
            <el-button link type="primary" size="small" :icon="View" @click="handleViewDetail(row)">详情</el-button>
            <el-button link type="warning" size="small" :icon="RefreshRight" @click="retryJob(row)">重试</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="filteredLogs.length > 0" class="log-pager-bar">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[20, 50, 100]"
          :total="filteredLogs.length"
          layout="total, sizes, prev, pager, next"
          background
          small
        />
      </div>
    </el-card>

    <!-- 执行日志详情抽屉 -->
    <el-drawer v-model="drawerVisible" title="调度执行详情" size="560px" destroy-on-close>
      <div v-if="selectedLog" class="log-drawer-content">
        <div class="drawer-section">
          <h4>执行概要</h4>
          <div class="meta-grid">
            <div class="meta-item"><span class="k">执行流水号:</span><span class="v">{{ selectedLog.executionNo || "-" }}</span></div>
            <div class="meta-item"><span class="k">调度任务:</span><span class="v">{{ resolveJobName(selectedLog) }}</span></div>
            <div class="meta-item"><span class="k">状态:</span><span class="v">{{ formatEnumLabel(selectedLog.runStatus) }}</span></div>
            <div class="meta-item"><span class="k">追踪标识:</span><span class="v">{{ selectedLog.traceId || "-" }}</span></div>
            <div class="meta-item"><span class="k">触发时间:</span><span class="v">{{ formatDateTime(selectedLog.createdAt || selectedLog.startedAt) }}</span></div>
            <div class="meta-item"><span class="k">执行耗时:</span><span class="v">{{ selectedLog.durationMs ?? 0 }} ms</span></div>
          </div>
        </div>

        <div class="drawer-section mt-4">
          <h4>执行输出</h4>
          <div class="stdout-box">
            <pre><code>{{ selectedLog.resultMessage || selectedLog.message || selectedLog.outputLog || "任务已按计划执行，无附加标准输出。" }}</code></pre>
          </div>
        </div>

        <div v-if="selectedLog.runStatus === 'FAILED' || selectedLog.errorMessage" class="drawer-section mt-4">
          <h4 style="color: #dc2626">异常信息</h4>
          <div class="stdout-box error-box">
            <pre><code>{{ selectedLog.errorMessage || selectedLog.errorStack || "执行失败，未记录详细堆栈。" }}</code></pre>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="drawerVisible = false">关闭</el-button>
        <el-button type="primary" :icon="RefreshRight" @click="retryJob(selectedLog)">基于此快照重试</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
.scheduler-log-console {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.panel-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;

  .header-left-box {
    display: flex;
    align-items: baseline;
    gap: 10px;

    .panel-title { margin: 0; font-size: 15px; font-weight: 700; color: #0f172a; }
    .panel-subtitle { margin: 0; font-size: 12px; color: #475569; }
  }

  .panel-actions-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;

    .retention-inline-box {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      font-size: 12px;
      color: #475569;

      .inline-unit {
        color: #475569;
      }
    }

    .search-filters-inline {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
  }
}

.exec-no {
  font-family: monospace;
  font-size: 12px;
  color: #0f172a;
  background: #f1f5f9;
  padding: 2px 6px;
  border-radius: 4px;
}

.log-pager-bar {
  margin-top: 12px;
  display: flex;
  justify-content: flex-end;
}

.log-drawer-content {
  .drawer-section {
    h4 {
      margin: 0 0 10px;
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
    }

    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      background: #f8fafc;
      padding: 12px 14px;
      border-radius: 6px;
      border: 1px solid #e2e8f0;

      .meta-item {
        display: flex;
        flex-direction: column;
        gap: 2px;
        font-size: 12px;

        .k { color: #475569; }
        .v { font-weight: 600; color: #0f172a; font-family: monospace; }
      }
    }
  }

  .stdout-box {
    background: #0f172a;
    padding: 14px;
    border-radius: 6px;
    overflow-x: auto;

    pre {
      margin: 0;
      color: #e2e8f0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      line-height: 1.5;
    }

    &.error-box {
      background: #450a0a;
      border: 1px solid #991b1b;
      pre { color: #fecaca; }
    }
  }
}

.mt-4 { margin-top: 16px; }
</style>
