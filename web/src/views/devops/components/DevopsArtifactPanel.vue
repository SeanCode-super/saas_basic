<script setup lang="ts">
import { Upload } from "@element-plus/icons-vue";
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import type { AppArtifactItem, AppServiceItem } from "@/api/modules/devops";

const props = defineProps<{
  visible: boolean;
  service: AppServiceItem | null;
  artifacts: AppArtifactItem[];
  uploadRemark: string;
  uploadSubmitting: boolean;
}>();

const emit = defineEmits<{
  (e: "update:visible", val: boolean): void;
  (e: "update:uploadRemark", val: string): void;
  (e: "file-change", evt: Event): void;
  (e: "submit-upload"): void;
  (e: "rollback", artifact: AppArtifactItem): void;
}>();
</script>

<template>
  <WorkspacePanel
    :model-value="props.visible"
    title="制品中心与多版本发布 (Artifact Hub & Rollback)"
    size="wide"
    @update:model-value="emit('update:visible', $event)"
  >
    <div v-if="props.service" class="artifact-content">
      <el-card shadow="never" class="mb-4 upload-card">
        <div class="upload-title">
          <el-icon color="#409eff"><Upload /></el-icon>
          <span>手动上传新制品部署 (Jar / Zip)</span>
        </div>
        <div class="upload-row">
          <input type="file" class="file-picker" @change="emit('file-change', $event)" />
          <el-input
            :model-value="props.uploadRemark"
            placeholder="发布备注 (如: 修复审批流回退漏洞)"
            size="default"
            style="flex: 1"
            @update:model-value="emit('update:uploadRemark', $event)"
          />
          <el-button type="primary" :loading="props.uploadSubmitting" @click="emit('submit-upload')">
            确认部署
          </el-button>
        </div>
      </el-card>

      <div class="artifact-history-section">
        <h4 class="history-h4">版本历史归档 (支持一键秒级回滚)</h4>
        <div v-if="props.artifacts.length === 0" class="empty-history">暂无归档制品</div>
        <div
          v-for="art in props.artifacts"
          :key="art.id"
          class="artifact-item"
          :class="{ 'current-art': art.isCurrent }"
        >
          <div class="art-info">
            <div class="art-top">
              <span class="art-tag font-mono">{{ art.versionTag }}</span>
              <el-tag v-if="art.isCurrent" size="small" type="success" effect="dark">当前生产版本</el-tag>
              <span class="art-file font-mono">{{ art.fileName }}</span>
            </div>
            <div class="art-meta font-mono">
              <span>大小: {{ (art.fileSizeBytes / (1024 * 1024)).toFixed(2) }} MB</span>
              <span>MD5: {{ art.fileMd5.slice(0, 8) }}...</span>
              <span>时间: {{ art.createdAt ? art.createdAt.replace("T", " ").slice(0, 19) : "-" }}</span>
              <span v-if="art.remark" class="text-secondary">备注: {{ art.remark }}</span>
            </div>
          </div>

          <div class="art-action">
            <el-button
              v-if="!art.isCurrent"
              size="small"
              type="warning"
              plain
              @click="emit('rollback', art)"
            >
              一键回滚至此版本
            </el-button>
          </div>
        </div>
      </div>
    </div>
  </WorkspacePanel>
</template>

<style scoped src="./devops-artifact-panel.css"></style>
