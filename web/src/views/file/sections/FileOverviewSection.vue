<script setup lang="ts">
import { computed, ref } from "vue";
import { Folder, UploadFilled, Document, Box, View, Download, CopyDocument } from "@element-plus/icons-vue";
import BaseCard from "@/components/base/BaseCard.vue";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import { resolveAuthorizedFileUrl, type FileObjectRow, type FileStorageRow, type FileUploadSessionRow } from "@/api/modules/file";
import { useAuthStore } from "@/stores/modules/auth";
import { copyFileObjectLink, fileObjectLink, handleFileObjectDownload } from "../file-object-actions";

const props = defineProps<{
  storagePolicy: {
    defaultAdapter: string;
  };
  uploadPolicy: {
    maxFileMb: number;
  };
  objectRows: FileObjectRow[];
  storageRows?: FileStorageRow[];
  uploadSessions?: FileUploadSessionRow[];
}>();

const previewDialogVisible = ref(false);
const previewItem = ref<FileObjectRow>();
const previewFailed = ref(false);
const authStore = useAuthStore();
const previewImage = computed(() => previewItem.value?.contentType?.startsWith("image/") ||
  /^(png|jpe?g|webp|gif|svg)$/i.test(previewItem.value?.fileExt || ""));

const totalFileBytes = computed(() => props.objectRows.reduce((sum, row) => sum + Number(row.fileSize || 0), 0));
const enabledStorageCount = computed(() => (props.storageRows || []).filter(row => row.status === "ENABLED").length);
const distribution = computed(() => {
  const storages = new Map((props.storageRows || []).map(s => [s.id, {name: s.storageName, count: 0, bytes: 0}]));
  const unassigned = { name: "未关联存储源", count: 0, bytes: 0 };
  const categories = new Map<string, { name: string; count: number; bytes: number }>();
  for (const file of props.objectRows) {
    const bytes = Number(file.fileSize || 0);
    const storage = file.storageId ? storages.get(file.storageId) || unassigned : unassigned;
    storage.count++;
    storage.bytes += bytes;
    const type = file.contentType?.split("/")[0];
    const category = type === "image" ? "图片" : type === "video" || type === "audio" ? "音视频" : "文档及其他文件";
    const group = categories.get(category) || {name: category, count: 0, bytes: 0};
    group.count++;
    group.bytes += bytes;
    categories.set(category, group);
  }
  const storageRows = [...storages.values()];
  if (unassigned.count) storageRows.push(unassigned);
  return { storages: storageRows, categories: [...categories.values()] };
});
function fileSize(bytes: number): string {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let value = bytes, index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return `${value.toLocaleString("zh-CN", {maximumFractionDigits: 1})} ${units[index]}`;
}
const showDistributions = ref(false);

function handlePreview(row: FileObjectRow) {
  previewItem.value = row;
  previewFailed.value = false;
  previewDialogVisible.value = true;
}
</script>

<template>
  <div class="file-overview">
    <!-- 存储中心核心遥测指标栏 (Sleek 40px Bar) -->
    <div class="file-telemetry-bar">
      <div class="telemetry-left">
        <div class="metric-item">
          <el-icon class="icon-blue"><Box /></el-icon>
          <span class="label">登记文件大小</span>
          <span class="value">{{ fileSize(totalFileBytes) }}</span>
        </div>
        <div class="divider"></div>
        <div class="metric-item">
          <el-icon class="icon-green"><Document /></el-icon>
          <span class="label">登记文件</span>
          <span class="value">{{ objectRows.length }} 个</span>
        </div>
        <div class="divider"></div>
        <div class="metric-item">
          <el-icon class="icon-purple"><UploadFilled /></el-icon>
          <span class="label">上传会话</span>
          <span class="value">{{ uploadSessions?.length || 0 }} 个</span>
        </div>
        <div class="divider"></div>
        <div class="metric-item">
          <el-icon class="icon-amber"><Folder /></el-icon>
          <span class="label">启用的存储源</span>
          <span class="value">{{ enabledStorageCount }} 个</span>
        </div>
      </div>
      <div class="telemetry-right">
        <el-button link type="primary" size="small" @click="showDistributions = !showDistributions">
          {{ showDistributions ? '收起登记分布' : '查看登记分布' }}
        </el-button>
      </div>
    </div>

    <!-- 存储分层分布与生命周期看板 (可折叠) -->
    <el-collapse-transition>
      <div v-show="showDistributions" class="charts-row mt-3">
        <!-- 多云存储池分布 -->
        <BaseCard class="chart-card">
          <template #header>
            <div class="panel-header">
              <h3>各存储源登记文件</h3>
              <p>按当前可见台账汇总，实际可读取的文件以下载结果为准。</p>
            </div>
          </template>
          <div class="pool-stack">
            <div v-for="storage in distribution.storages" :key="storage.name" class="pool-item">
              <div class="pool-head"><span class="pool-name">{{ storage.name }}</span>
                <span class="pool-cap">{{ storage.count }} 个 · {{ fileSize(storage.bytes) }}</span></div>
            </div>
            <span v-if="!distribution.storages.length">暂无存储源登记信息</span>
          </div>
        </BaseCard>

        <!-- 文件类型占比分布 -->
        <BaseCard class="chart-card">
          <template #header>
            <div class="panel-header">
              <h3>登记文件类型</h3>
              <p>按登记的文件类型统计数量和大小。</p>
            </div>
          </template>
          <div class="category-grid">
            <div v-for="group in distribution.categories" :key="group.name" class="cat-pill">
              <div class="cat-info"><span class="cat-title">{{ group.name }}</span>
                <span class="cat-num">{{ group.count }} 个 · {{ fileSize(group.bytes) }}</span></div>
            </div>
            <span v-if="!distribution.categories.length">暂无登记文件</span>
          </div>
        </BaseCard>
      </div>
    </el-collapse-transition>

    <!-- 最近活跃文件对象台账 -->
    <el-card shadow="never" class="mt-4">
      <template #header>
        <div class="panel-header-row">
          <div>
            <h3 class="panel-title">文件资产台账与快速操作</h3>
            <p class="panel-subtitle">所有上传入库的结构化与非结构化文件对象，支持在线预览、下载、鉴权直链与生命周期跟踪。</p>
          </div>
        </div>
      </template>

      <el-table :data="objectRows" border stripe style="width: 100%">
        <el-table-column prop="fileName" label="文件名" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <div style="display: flex; align-items: center; gap: 8px">
              <el-icon style="color: #3b82f6"><Document /></el-icon>
              <span style="font-weight: 600; color: #0f172a">{{ row.fileName || '未知文件' }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="objectKey" label="对象 Key / 路径" min-width="158" show-overflow-tooltip />
        <el-table-column prop="bizType" label="业务类型" width="122" show-overflow-tooltip>
          <template #default="{ row }">
            <el-tag size="small">{{ row.bizType || 'PORTAL_ASSET' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="fileSize" label="大小" width="84">
          <template #default="{ row }">
            <span>{{ row.fileSize == null ? '—' : fileSize(Number(row.fileSize)) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="visibility" label="可见性" width="88">
          <template #default="{ row }">
            <el-tag size="small" :type="row.visibility === 'PUBLIC' ? 'success' : 'info'">
              {{ row.visibility === 'PUBLIC' ? '公开' : '私有鉴权' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="台账状态" width="96">
          <template #default="{ row }">
            <el-tag size="small">{{ ['ACTIVE','AVAILABLE','STORED'].includes(row.status) ? '已登记' : (row.status || '已登记') }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="255" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" :icon="View" @click="handlePreview(row)">预览</el-button>
            <el-button link type="primary" :icon="CopyDocument" @click="copyFileObjectLink(row)">复制直链</el-button>
            <el-button link type="success" :icon="Download" @click="handleFileObjectDownload(row)">下载</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 预览面板 -->
    <WorkspacePanel v-model="previewDialogVisible" :title="previewItem?.fileName || '文件预览'" width="640px" destroy-on-close>
      <div v-if="previewItem" style="text-align: center; padding: 16px">
        <img v-if="previewImage && !previewFailed" :src="resolveAuthorizedFileUrl(fileObjectLink(previewItem), authStore.token)"
          :alt="previewItem.fileName" style="max-width: 100%; max-height: 400px" @error="previewFailed = true" />
        <p v-else>{{ previewFailed ? '图片未能读取，可点击下载查看原因。' : '请下载后查看此类型的文件。' }}</p>
      </div>
      <template #footer>
        <el-button @click="previewDialogVisible = false">关闭</el-button>
        <el-button v-if="previewItem" type="primary" :icon="Download" @click="handleFileObjectDownload(previewItem)">下载文件</el-button>
      </template>
    </WorkspacePanel>
  </div>
</template>

<style scoped lang="scss">
.file-overview {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.file-telemetry-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 18px;
  background: rgba(255, 255, 255, 0.90);
  backdrop-filter: blur(28px) saturate(210%) contrast(104%);
  -webkit-backdrop-filter: blur(28px) saturate(210%) contrast(104%);
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.88);
  box-shadow: inset 0 1.5px 2px 0 rgba(255, 255, 255, 0.98), 0 10px 25px -5px rgba(12, 34, 56, 0.05);

  .telemetry-left {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
  }

  .metric-item {
    display: flex;
    align-items: center;
    gap: 8px;

    .icon-blue { color: #2563eb; }
    .icon-purple { color: #9333ea; }
    .icon-green { color: #16a34a; }
    .icon-amber { color: #d97706; }

    .label {
      font-size: 13px;
      color: #475569;
    }

    .value {
      font-size: 13px;
      font-weight: 600;
      color: #0f172a;
    }
  }

  .divider {
    width: 1px;
    height: 14px;
    background: #e2e8f0;
  }
}

.charts-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
}

.pool-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 8px 0;

  .pool-item {
    display: flex;
    flex-direction: column;
    gap: 6px;

    .pool-head {
      display: flex;
      justify-content: space-between;
      font-size: 13px;

      .pool-name {
        font-weight: 600;
        color: #334155;
      }

      .pool-cap {
        color: #475569;
        font-weight: 500;
      }
    }
  }
}

.category-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 8px 0;

  .cat-pill {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 12px;

    .cat-badge {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex-shrink: 0;

      &.badge-blue { background: #3b82f6; }
      &.badge-green { background: #10b981; }
      &.badge-purple { background: #8b5cf6; }
      &.badge-amber { background: #f59e0b; }
    }

    .cat-info {
      display: flex;
      flex-direction: column;
      gap: 2px;

      .cat-title {
        font-size: 12px;
        color: #475569;
      }

      .cat-num {
        font-size: 14px;
        font-weight: 700;
        color: #0f172a;
      }
    }
  }
}

.panel-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  .panel-title {
    margin: 0 0 4px;
    font-size: 16px;
    font-weight: 700;
    color: #0f172a;
  }

  .panel-subtitle {
    margin: 0;
    font-size: 12px;
    color: #475569;
  }
}

.mt-4 {
  margin-top: 16px;
}
</style>
